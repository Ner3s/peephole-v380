import { CameraConfig } from "./config";
import { CameraSession } from "./camera-session";

export class CameraManager {
  private readonly sessions = new Map<string, CameraSession>();
  private readonly configs = new Map<string, CameraConfig>();
  private readonly inactivityTimeoutMs: number;

  constructor(cameras: CameraConfig[], inactivityTimeoutMs: number) {
    this.inactivityTimeoutMs = inactivityTimeoutMs;

    for (const camera of cameras) {
      this.configs.set(camera.id, camera);
      this.sessions.set(
        camera.id,
        new CameraSession(camera, inactivityTimeoutMs),
      );
    }
  }

  getSession(id: string): CameraSession | undefined {
    return this.sessions.get(id);
  }

  hasCamera(id: string): boolean {
    return this.sessions.has(id);
  }

  listPublicStates() {
    return Array.from(this.sessions.values()).map((session) =>
      session.getPublicState(),
    );
  }

  listCameraConfigs() {
    return Array.from(this.configs.values());
  }

  getCameraConfig(id: string): CameraConfig | undefined {
    return this.configs.get(id);
  }

  addCamera(camera: CameraConfig): CameraConfig {
    if (this.configs.has(camera.id)) {
      throw new Error(`Camera id already exists: ${camera.id}`);
    }

    this.configs.set(camera.id, camera);
    this.sessions.set(
      camera.id,
      new CameraSession(camera, this.inactivityTimeoutMs),
    );
    return camera;
  }

  updateCamera(id: string, patch: Partial<CameraConfig>): CameraConfig {
    const current = this.configs.get(id);
    if (!current) {
      throw new Error("Camera not found");
    }

    const updated: CameraConfig = {
      ...current,
      ...patch,
      id,
    };

    const existingSession = this.sessions.get(id);
    if (existingSession) {
      existingSession.disconnect();
    }

    this.configs.set(id, updated);
    this.sessions.set(id, new CameraSession(updated, this.inactivityTimeoutMs));
    return updated;
  }

  removeCamera(id: string): void {
    const existingSession = this.sessions.get(id);
    if (!existingSession) {
      throw new Error("Camera not found");
    }

    existingSession.disconnect();
    this.sessions.delete(id);
    this.configs.delete(id);
  }
}
