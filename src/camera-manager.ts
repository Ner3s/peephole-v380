import { CameraConfig } from "./config";
import { CameraSession } from "./camera-session";

export class CameraManager {
  private readonly sessions = new Map<string, CameraSession>();

  constructor(cameras: CameraConfig[], inactivityTimeoutMs: number) {
    for (const camera of cameras) {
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
}
