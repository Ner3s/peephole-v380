import * as net from "net";
import * as stream from "stream";
import * as t from "typebase";
import { CameraConfig } from "./config";
import {
  generatePassword,
  loginRespStruct,
  loginStruct,
  streamLogin301RespStruct,
  streamLoginLanStruct,
  streamStartStruct,
  streamStruct,
} from "./protocol";

type SessionState = "disconnected" | "connecting" | "connected" | "error";

interface PendingPacket {
  type: number;
  totalFrame: number;
  curFrame: number;
  len: number;
}

interface StreamClient {
  id: number;
  stream: stream.PassThrough;
  hasIframe: boolean;
}

const TOTAL_PFRAME = 20;

export class CameraSession {
  private readonly camera: CameraConfig;
  private readonly inactivityTimeoutMs: number;

  private state: SessionState = "disconnected";
  private streamSocket?: net.Socket;
  private connectPromise?: Promise<void>;
  private idleTimer?: NodeJS.Timeout;
  private pendingPacket?: PendingPacket;

  private curId = 0;
  private width = 0;
  private height = 0;
  private fps = 20;
  private lastError?: string;

  private videoPacketQueue: Buffer[] = [];
  private audioPacketQueue: Buffer[] = [];

  private pFrame: Buffer[] = [];
  private iFrame?: Buffer;

  private readonly videoClients = new Map<number, StreamClient>();
  private readonly audioClients = new Map<number, StreamClient>();

  constructor(camera: CameraConfig, inactivityTimeoutMs: number) {
    this.camera = camera;
    this.inactivityTimeoutMs = inactivityTimeoutMs;
  }

  getId(): string {
    return this.camera.id;
  }

  getName(): string {
    return this.camera.name || this.camera.id;
  }

  getFps(): number {
    return this.fps;
  }

  getConfig(): CameraConfig {
    return this.camera;
  }

  getPublicState() {
    return {
      id: this.camera.id,
      name: this.getName(),
      ip: this.camera.ip,
      state: this.state,
      viewers: this.videoClients.size,
      fps: this.fps,
      resolution:
        this.width > 0 && this.height > 0
          ? `${this.width}x${this.height}`
          : null,
      lastError: this.lastError ?? null,
    };
  }

  async ensureStreaming(): Promise<void> {
    this.cancelIdleClose();

    if (this.state === "connected") {
      return;
    }

    if (this.connectPromise) {
      await this.connectPromise;
      return;
    }

    this.state = "connecting";
    this.lastError = undefined;

    this.connectPromise = this.connectInternal()
      .then(() => {
        this.state = "connected";
      })
      .catch((err: Error) => {
        this.state = "error";
        this.lastError = err.message;
        this.disconnect();
        throw err;
      })
      .finally(() => {
        this.connectPromise = undefined;
      });

    await this.connectPromise;
  }

  createVideoClient() {
    const id = ++this.curId;
    const pass = new stream.PassThrough();
    const client: StreamClient = {
      id,
      stream: pass,
      hasIframe: true,
    };

    this.videoClients.set(id, client);
    this.cancelIdleClose();

    if (this.iFrame) {
      pass.write(this.iFrame);
      for (const frame of this.pFrame) {
        pass.write(frame);
      }
    }

    return {
      id,
      stream: pass,
      release: () => {
        this.videoClients.delete(id);
        this.scheduleIdleCloseIfNeeded();
      },
    };
  }

  createAudioClient() {
    const id = ++this.curId;
    const pass = new stream.PassThrough();
    const client: StreamClient = {
      id,
      stream: pass,
      hasIframe: false,
    };

    this.audioClients.set(id, client);
    this.cancelIdleClose();

    return {
      id,
      stream: pass,
      release: () => {
        this.audioClients.delete(id);
        this.scheduleIdleCloseIfNeeded();
      },
    };
  }

  disconnect(): void {
    if (this.streamSocket) {
      this.streamSocket.removeAllListeners();
      this.streamSocket.destroy();
      this.streamSocket = undefined;
    }

    this.pendingPacket = undefined;
    this.videoPacketQueue = [];
    this.audioPacketQueue = [];
    this.pFrame = [];
    this.iFrame = undefined;

    this.state = "disconnected";
  }

  private async connectInternal(): Promise<void> {
    const loginResponse = await this.login();
    await this.startStream(loginResponse.authTicket);
  }

  private login(): Promise<any> {
    return new Promise((resolve, reject) => {
      const socketAuth = net.connect({
        host: this.camera.ip,
        port: this.camera.port ?? 8800,
      });

      socketAuth.setTimeout(5000);

      socketAuth.on("connect", () => {
        const buff = Buffer.alloc(256);
        const ptr = new t.Pointer(buff, 0);

        loginStruct.pack(ptr, {
          command: 1167,
          deviceId: Buffer.from(this.camera.id),
          unknown1: 1022,
          unknown2: 2,
          unknown3: 1,
          hostDateTime: [],
          username: Buffer.from(this.camera.username),
          password: generatePassword(this.camera.password),
        });

        socketAuth.write(buff);
      });

      socketAuth.on("data", (data) => {
        try {
          const loginResp = loginRespStruct.unpack(new t.Pointer(data));
          if (loginResp.command !== 1168) {
            throw new Error(`Unexpected login command ${loginResp.command}`);
          }

          if (loginResp.loginResult === 1001) {
            resolve(loginResp);
            return;
          }

          if (loginResp.loginResult === 1011) {
            throw new Error(`Invalid username for camera ${this.camera.id}`);
          }

          if (loginResp.loginResult === 1012) {
            throw new Error(`Invalid password for camera ${this.camera.id}`);
          }

          if (loginResp.loginResult === 1018) {
            throw new Error(`Invalid device id for camera ${this.camera.id}`);
          }

          throw new Error(
            `Camera ${this.camera.id} login failed with ${loginResp.loginResult}`,
          );
        } catch (err) {
          reject(err);
        } finally {
          socketAuth.destroy();
        }
      });

      socketAuth.on("timeout", () => {
        socketAuth.destroy();
        reject(new Error(`Login timeout for camera ${this.camera.id}`));
      });

      socketAuth.on("error", (err) => {
        reject(
          new Error(
            `Login socket error for camera ${this.camera.id}: ${err.message}`,
          ),
        );
      });
    });
  }

  private startStream(authTicket: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const socketStream = net.connect({
        host: this.camera.ip,
        port: this.camera.port ?? 8800,
      });

      const buff = Buffer.alloc(256);
      let stage = 0;

      this.streamSocket = socketStream;

      socketStream.setTimeout(5000);
      socketStream.setNoDelay(true);

      socketStream.on("connect", () => {
        const ptr = new t.Pointer(buff, 0);

        streamLoginLanStruct.pack(ptr, {
          command: 301,
          deviceId: Buffer.from(this.camera.id),
          unknown1: 0,
          maybeFps: this.camera.targetFps ?? 20,
          authTicket,
          unknown4: 4096 + 1,
          resolution: this.camera.resolution ?? 1,
        });

        socketStream.write(buff);
      });

      socketStream.on("readable", () => {
        if (stage !== 0) {
          this.handleReadable();
          return;
        }

        const data = socketStream.read(socketStream.readableLength);
        if (data === null) {
          return;
        }

        try {
          const streamLoginResp = streamLogin301RespStruct.unpack(
            new t.Pointer(data),
          );
          if (streamLoginResp.command !== 401) {
            throw new Error(
              `Stream login for ${this.camera.id}: expected 401, got ${streamLoginResp.command}`,
            );
          }

          if (
            streamLoginResp.v21 !== -11 &&
            streamLoginResp.v21 !== -12 &&
            streamLoginResp.v21 !== 402 &&
            streamLoginResp.v21 !== 1001
          ) {
            throw new Error(
              `Stream login for ${this.camera.id}: unsupported code ${streamLoginResp.v21}`,
            );
          }

          this.width = streamLoginResp.width;
          this.height = streamLoginResp.height;
          this.fps = streamLoginResp.maybeFps || 20;

          const startReqPtr = new t.Pointer(buff, 0);
          streamStartStruct.pack(startReqPtr, {
            command: 303,
            unknown1: streamLoginResp.v21,
          });

          socketStream.write(buff);
          stage = 1;
          resolve();
        } catch (err) {
          reject(err);
        }
      });

      socketStream.on("end", () => {
        this.lastError = `Camera ${this.camera.id} stream socket ended`;
        this.endAllClientStreams();
        this.disconnect();
      });

      socketStream.on("timeout", () => {
        this.lastError = `Camera ${this.camera.id} stream timeout`;
        this.endAllClientStreams();
        this.disconnect();
      });

      socketStream.on("error", (err) => {
        if (stage === 0) {
          reject(err);
          return;
        }

        this.lastError = `Camera ${this.camera.id} stream error: ${err.message}`;
        this.endAllClientStreams();
        this.disconnect();
      });
    });
  }

  private handleReadable() {
    if (!this.streamSocket) {
      return;
    }

    while (true) {
      if (!this.pendingPacket) {
        const header = this.streamSocket.read(12);
        if (header === null) {
          break;
        }

        if (header[0] === 0x6f || header[0] === 0x1f) {
          continue;
        }

        if (header[0] !== 0x7f) {
          continue;
        }

        const packet = streamStruct.unpack(new t.Pointer(header, 1));

        if (
          packet.len > 500 ||
          !packet.totalFrame ||
          packet.curFrame > packet.totalFrame
        ) {
          this.lastError = `Camera ${this.camera.id} received invalid packet`;
          continue;
        }

        this.pendingPacket = {
          type: packet.type,
          totalFrame: packet.totalFrame,
          curFrame: packet.curFrame,
          len: packet.len,
        };
      }

      const payload = this.streamSocket.read(this.pendingPacket.len);
      if (payload === null) {
        break;
      }

      this.handlePayload(this.pendingPacket, payload);
      this.pendingPacket = undefined;
    }
  }

  private handlePayload(packet: PendingPacket, payload: Buffer): void {
    switch (packet.type) {
      case 0x00: {
        this.videoPacketQueue.push(payload);
        if (packet.curFrame === packet.totalFrame - 1) {
          const frame = Buffer.concat(this.videoPacketQueue);
          this.iFrame = frame;
          this.pFrame = [];

          for (const client of this.videoClients.values()) {
            client.stream.write(frame);
          }

          this.videoPacketQueue = [];
        }
        break;
      }

      case 0x01: {
        this.videoPacketQueue.push(payload);
        if (packet.curFrame === packet.totalFrame - 1) {
          const frame = Buffer.concat(this.videoPacketQueue);
          if (this.pFrame.length <= TOTAL_PFRAME) {
            this.pFrame.push(frame);
          }

          for (const client of this.videoClients.values()) {
            if (client.hasIframe) {
              client.stream.write(frame);
            }
          }

          this.videoPacketQueue = [];
        }
        break;
      }

      case 0x16: {
        this.audioPacketQueue.push(payload);
        if (packet.curFrame === packet.totalFrame - 1) {
          const frame = Buffer.concat(this.audioPacketQueue).slice(20);
          for (const client of this.audioClients.values()) {
            client.stream.write(frame);
          }

          this.audioPacketQueue = [];
        }
        break;
      }

      default:
        break;
    }
  }

  private endAllClientStreams(): void {
    for (const client of this.videoClients.values()) {
      client.stream.end();
    }

    for (const client of this.audioClients.values()) {
      client.stream.end();
    }

    this.videoClients.clear();
    this.audioClients.clear();
  }

  private cancelIdleClose(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
  }

  private scheduleIdleCloseIfNeeded(): void {
    if (this.videoClients.size > 0 || this.audioClients.size > 0) {
      return;
    }

    this.cancelIdleClose();
    this.idleTimer = setTimeout(() => {
      this.disconnect();
    }, this.inactivityTimeoutMs);
  }
}
