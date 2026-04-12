import * as fs from "fs";

export interface CameraConfig {
  id: string;
  name?: string;
  ip: string;
  port?: number;
  username: string;
  password: string;
  enabled?: boolean;
}

interface CamerasFile {
  httpPort?: number;
  inactivityTimeoutMs?: number;
  cameras: CameraConfig[];
}

export interface AppRuntimeConfig {
  httpPort: number;
  inactivityTimeoutMs: number;
  cameras: CameraConfig[];
}

function ensureNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
}

function assertCamera(camera: CameraConfig, index: number): void {
  if (!camera.id || typeof camera.id !== "string") {
    throw new Error(`Camera at index ${index} has invalid id`);
  }

  if (!camera.ip || typeof camera.ip !== "string") {
    throw new Error(`Camera ${camera.id} has invalid ip`);
  }

  if (!camera.username || typeof camera.username !== "string") {
    throw new Error(`Camera ${camera.id} has invalid username`);
  }

  if (!camera.password || typeof camera.password !== "string") {
    throw new Error(`Camera ${camera.id} has invalid password`);
  }

  if (
    camera.port !== undefined &&
    (!Number.isInteger(camera.port) || camera.port <= 0)
  ) {
    throw new Error(`Camera ${camera.id} has invalid port`);
  }
}

export function loadRuntimeConfig(
  configPath: string,
  envPort?: string,
  envInactivityTimeoutMs?: string,
): AppRuntimeConfig {
  if (!fs.existsSync(configPath)) {
    throw new Error(`Config file not found at ${configPath}`);
  }

  const raw = fs.readFileSync(configPath, "utf-8");
  const parsed = JSON.parse(raw) as CamerasFile;

  if (!Array.isArray(parsed.cameras) || parsed.cameras.length === 0) {
    throw new Error("Config must contain a non-empty cameras array");
  }

  const enabledCameras = parsed.cameras.filter((camera, index) => {
    assertCamera(camera, index);
    return camera.enabled !== false;
  });

  const ids = new Set<string>();
  for (const camera of enabledCameras) {
    if (ids.has(camera.id)) {
      throw new Error(`Duplicate camera id found: ${camera.id}`);
    }

    ids.add(camera.id);
  }

  return {
    httpPort: ensureNumber(envPort ?? parsed.httpPort, 4000),
    inactivityTimeoutMs: ensureNumber(
      envInactivityTimeoutMs ?? parsed.inactivityTimeoutMs,
      45000,
    ),
    cameras: enabledCameras.map((camera) => ({
      ...camera,
      port: camera.port ?? 8800,
    })),
  };
}
