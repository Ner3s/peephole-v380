import * as fs from "fs";

export type QualityProfile = "low" | "balanced" | "high";
export type LatencyProfile = "low" | "balanced";

export interface CameraConfig {
  id: string;
  name?: string;
  ip: string;
  port?: number;
  username: string;
  password: string;
  enabled?: boolean;
  qualityProfile?: QualityProfile;
  latencyProfile?: LatencyProfile;
  targetFps?: number;
  resolution?: 0 | 1;
}

export interface CamerasFile {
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

  if (
    camera.targetFps !== undefined &&
    (!Number.isInteger(camera.targetFps) ||
      camera.targetFps < 5 ||
      camera.targetFps > 30)
  ) {
    throw new Error(`Camera ${camera.id} has invalid targetFps`);
  }

  if (
    camera.resolution !== undefined &&
    camera.resolution !== 0 &&
    camera.resolution !== 1
  ) {
    throw new Error(`Camera ${camera.id} has invalid resolution`);
  }

  if (
    camera.qualityProfile !== undefined &&
    camera.qualityProfile !== "low" &&
    camera.qualityProfile !== "balanced" &&
    camera.qualityProfile !== "high"
  ) {
    throw new Error(`Camera ${camera.id} has invalid qualityProfile`);
  }

  if (
    camera.latencyProfile !== undefined &&
    camera.latencyProfile !== "low" &&
    camera.latencyProfile !== "balanced"
  ) {
    throw new Error(`Camera ${camera.id} has invalid latencyProfile`);
  }
}

export function normalizeCameraConfig(camera: CameraConfig): CameraConfig {
  return {
    ...camera,
    port: camera.port ?? 8800,
    enabled: camera.enabled !== false,
    qualityProfile: camera.qualityProfile ?? "balanced",
    latencyProfile: camera.latencyProfile ?? "balanced",
    targetFps: camera.targetFps ?? 20,
    resolution: camera.resolution ?? 1,
  };
}

export function readCamerasFile(configPath: string): CamerasFile {
  if (!fs.existsSync(configPath)) {
    throw new Error(`Config file not found at ${configPath}`);
  }

  const raw = fs.readFileSync(configPath, "utf-8");
  return JSON.parse(raw) as CamerasFile;
}

export function writeCamerasFile(configPath: string, data: CamerasFile): void {
  fs.writeFileSync(configPath, JSON.stringify(data, null, 2), "utf-8");
}

export function sanitizeCamera(camera: CameraConfig) {
  const { password, ...safe } = camera;
  return safe;
}

export function loadRuntimeConfig(
  configPath: string,
  envPort?: string,
  envInactivityTimeoutMs?: string,
): AppRuntimeConfig {
  if (!fs.existsSync(configPath)) {
    throw new Error(`Config file not found at ${configPath}`);
  }

  const parsed = readCamerasFile(configPath);

  if (!Array.isArray(parsed.cameras)) {
    throw new Error("Config must contain a cameras array");
  }

  const normalized = parsed.cameras.map((camera, index) => {
    assertCamera(camera, index);
    return normalizeCameraConfig(camera);
  });

  const ids = new Set<string>();
  for (const camera of normalized) {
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
    cameras: normalized.filter((camera) => camera.enabled !== false),
  };
}
