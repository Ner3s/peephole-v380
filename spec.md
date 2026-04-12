# Peephole V380 - Specification

## Goal

Build a lightweight Node.js application (Express) based on the ideas from `v380-nodejs`, with support for multiple V380 cameras, a dashboard, per-camera stream route, separated frontend, and containerization.

## Mandatory Features

### 1. Multi-camera support

- The application must support one or more cameras at the same time.
- Cameras are identified by a unique `id`.
- Every camera has independent connection state and stream session.

### 2. Dashboard route

- Route: `/`
- Must show all configured cameras.
- Must provide quick stream preview and a link/button to the dedicated camera page.

### 3. Per-camera stream page

- Route: `/cameras/:id/stream`
- Must render only the selected camera stream and metadata.
- If camera id does not exist, return `404` with clear message.

### 4. Stream endpoint by id

- Route: `/cameras/:id/video.flv`
- Must provide live stream for the selected camera.
- Route should initialize camera connection on demand if not connected.

### 5. Configuration file for all cameras

- File path: `config/cameras.json`
- Must support a list of cameras in one file.
- Camera fields:
  - `id` (string, required, unique)
  - `name` (string, optional)
  - `ip` (string, required)
  - `port` (number, optional, default `8800`)
  - `username` (string, required)
  - `password` (string, required)
  - `enabled` (boolean, optional, default `true`)

### 6. On-demand connection strategy

- Camera stream session should start only when first viewer requests stream.
- Session should be reused while viewers exist.
- Session should be closed after inactivity timeout.

### 7. Lightweight architecture

- Backend: Express + TypeScript.
- Frontend: static files separated from backend source (`frontend/`), served by Express.
- No heavy frontend framework required.

### 8. Containerizable delivery

- Include Dockerfile and `.dockerignore`.
- Build and run app in container with environment-driven HTTP port and config path.

## Non-functional Requirements

- Keep CPU and memory usage low where possible.
- Handle camera offline/auth errors without crashing the process.
- Keep logs concise and useful for operations.

## API / Routes

- `GET /` -> dashboard HTML
- `GET /cameras` -> JSON list with runtime state
- `GET /cameras/:id/stream` -> camera page HTML
- `GET /cameras/:id/video.flv` -> camera FLV video+audio stream
- `GET /health` -> health check JSON

## Runtime Configuration

Environment variables:

- `PORT` (default: `4000`)
- `CAMERAS_CONFIG_PATH` (default: `config/cameras.json`)
- `CAMERA_IDLE_TIMEOUT_MS` (default: `45000`)

## Acceptance Criteria

1. With at least 2 configured cameras, dashboard shows both cameras.
2. Accessing `/cameras/<id>/stream` starts/reuses stream only for that camera.
3. Invalid camera id returns HTTP 404 and does not crash app.
4. App builds with TypeScript and starts with Node.
5. App can run in Docker and serve routes correctly.
