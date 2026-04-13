import path from "path";
import { loadRuntimeConfig } from "./config";
import { CameraManager } from "./camera-manager";
import { createServer } from "./server";

function bootstrap() {
  const configPath = process.env.CAMERAS_CONFIG_PATH || "config/cameras.json";
  const runtimeConfig = loadRuntimeConfig(
    configPath,
    process.env.PORT,
    process.env.CAMERA_IDLE_TIMEOUT_MS,
  );

  const manager = new CameraManager(
    runtimeConfig.cameras,
    runtimeConfig.inactivityTimeoutMs,
  );
  const app = createServer(manager, {
    appPort: runtimeConfig.httpPort,
    frontendDir: path.resolve(process.cwd(), "frontend"),
    configPath,
  });

  app.listen(runtimeConfig.httpPort, () => {
    // eslint-disable-next-line no-console
    console.log(`Peephole V380 running on port ${runtimeConfig.httpPort}`);
  });
}

bootstrap();
