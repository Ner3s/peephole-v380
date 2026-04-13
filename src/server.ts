import express, { Request, Response } from "express";
import ffmpeg from "fluent-ffmpeg";
import path from "path";
import { CameraManager } from "./camera-manager";
import {
  CameraConfig,
  normalizeCameraConfig,
  readCamerasFile,
  sanitizeCamera,
  writeCamerasFile,
} from "./config";

interface ServerOptions {
  frontendDir: string;
  appPort: number;
  configPath: string;
}

export function createServer(manager: CameraManager, options: ServerOptions) {
  const app = express();

  app.use(express.json());
  app.use("/assets", express.static(path.join(options.frontendDir, "assets")));

  function persistConfigFromManager() {
    const current = readCamerasFile(options.configPath);
    writeCamerasFile(options.configPath, {
      ...current,
      cameras: manager.listCameraConfigs(),
    });
  }

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      cameras: manager.listPublicStates().length,
    });
  });

  app.get("/cameras", (_req, res) => {
    res.json({
      cameras: manager.listPublicStates(),
    });
  });

  app.get("/api/cameras/config", (_req, res) => {
    res.json({
      cameras: manager
        .listCameraConfigs()
        .map((camera) => sanitizeCamera(camera)),
    });
  });

  app.post("/api/cameras", (req: Request, res: Response) => {
    try {
      const camera = normalizeCameraConfig(req.body as CameraConfig);
      if (!camera.id || !camera.ip || !camera.username || !camera.password) {
        res.status(400).json({
          error: "Missing required fields: id, ip, username, password",
        });
        return;
      }

      const created = manager.addCamera(camera);
      persistConfigFromManager();
      res.status(201).json(sanitizeCamera(created));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to add camera";
      res.status(400).json({ error: message });
    }
  });

  app.put("/api/cameras/:id", (req: Request, res: Response) => {
    try {
      if (!manager.hasCamera(req.params.id)) {
        res.status(404).json({ error: "Camera not found" });
        return;
      }

      const current = manager.getCameraConfig(req.params.id);
      if (!current) {
        res.status(404).json({ error: "Camera not found" });
        return;
      }

      const patch = req.body as Partial<CameraConfig>;
      const updated = manager.updateCamera(
        req.params.id,
        normalizeCameraConfig({
          ...current,
          ...patch,
          id: req.params.id,
        }),
      );
      persistConfigFromManager();
      res.json(sanitizeCamera(updated));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to update camera";
      res.status(400).json({ error: message });
    }
  });

  app.delete("/api/cameras/:id", (req: Request, res: Response) => {
    try {
      if (!manager.hasCamera(req.params.id)) {
        res.status(404).json({ error: "Camera not found" });
        return;
      }

      manager.removeCamera(req.params.id);
      persistConfigFromManager();
      res.status(204).send();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to remove camera";
      res.status(400).json({ error: message });
    }
  });

  app.get("/cameras/:id/stream", (req, res) => {
    if (!manager.hasCamera(req.params.id)) {
      res.status(404).send("Camera not found");
      return;
    }

    res.sendFile(path.join(options.frontendDir, "camera.html"));
  });

  app.get("/:id/stream", (req, res) => {
    if (!manager.hasCamera(req.params.id)) {
      res.status(404).send("Camera not found");
      return;
    }

    res.sendFile(path.join(options.frontendDir, "camera.html"));
  });

  app.get("/cameras/:id/audio.flv", async (req: Request, res: Response) => {
    const session = manager.getSession(req.params.id);
    if (!session) {
      res.status(404).send("Camera not found");
      return;
    }

    try {
      await session.ensureStreaming();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to connect camera";
      res.status(502).send(message);
      return;
    }

    const audioClient = session.createAudioClient();
    res.contentType("flv");

    const command = ffmpeg()
      .format("flv")
      .input(audioClient.stream)
      .withInputOption([
        "-f s16le",
        "-ar 8000",
        "-acodec adpcm_ima_ws",
        "-ac 1",
      ])
      .noVideo()
      .audioBitrate("32k")
      .audioCodec("aac")
      .audioFrequency(8000)
      .audioChannels(1);

    const cleanup = () => {
      audioClient.release();
      command.kill("SIGKILL");
    };

    res.on("close", cleanup);
    res.on("error", cleanup);

    command
      .on("end", () => {
        audioClient.release();
      })
      .on("error", () => {
        audioClient.release();
      })
      .pipe(res, { end: true });
  });

  app.get("/cameras/:id/video.flv", async (req: Request, res: Response) => {
    const session = manager.getSession(req.params.id);
    if (!session) {
      res.status(404).send("Camera not found");
      return;
    }

    try {
      await session.ensureStreaming();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to connect camera";
      res.status(502).send(message);
      return;
    }

    const videoClient = session.createVideoClient();
    const fps = Math.max(session.getFps() || 20, 1);

    res.contentType("flv");

    const command = ffmpeg()
      .input(videoClient.stream)
      .withInputOption([
        "-vcodec h264",
        "-probesize 32",
        "-formatprobesize 0",
        "-avioflags direct",
        "-flags low_delay",
      ])
      .withInputFPS(fps)
      .input(
        `http://127.0.0.1:${options.appPort}/cameras/${req.params.id}/audio.flv`,
      )
      .format("flv")
      .flvmeta()
      .videoCodec("copy")
      .audioCodec("copy")
      .fps(fps);

    const cleanup = () => {
      videoClient.release();
      command.kill("SIGKILL");
    };

    res.on("close", cleanup);
    res.on("error", cleanup);

    command
      .on("end", () => {
        videoClient.release();
      })
      .on("error", () => {
        videoClient.release();
      })
      .pipe(res, { end: true });
  });

  app.get("/cameras/:id/stream.flv", async (req: Request, res: Response) => {
    const session = manager.getSession(req.params.id);
    if (!session) {
      res.status(404).send("Camera not found");
      return;
    }

    try {
      await session.ensureStreaming();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to connect camera";
      res.status(502).send(message);
      return;
    }

    const videoClient = session.createVideoClient();
    const fps = Math.max(session.getFps() || 20, 1);

    res.contentType("flv");
    res.setHeader("Cache-Control", "no-store, no-cache");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const command = ffmpeg()
      .input(videoClient.stream)
      .withInputOption([
        "-vcodec h264",
        "-probesize 32",
        "-formatprobesize 0",
        "-avioflags direct",
        "-flags low_delay",
      ])
      .withInputFPS(fps)
      .format("flv")
      .videoCodec("copy")
      .noAudio()
      .fps(fps);

    const cleanup = () => {
      videoClient.release();
      command.kill("SIGKILL");
    };

    res.on("close", cleanup);
    res.on("error", cleanup);

    command
      .on("end", () => {
        videoClient.release();
      })
      .on("error", () => {
        videoClient.release();
      })
      .pipe(res, { end: true });
  });

  app.get("/", (_req, res) => {
    res.sendFile(path.join(options.frontendDir, "dashboard.html"));
  });

  return app;
}
