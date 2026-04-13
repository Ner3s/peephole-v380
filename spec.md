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
- Must include a settings panel to add, edit, and remove cameras.

### 3. Per-camera stream page

- Route: `/cameras/:id/stream`
- Must render only the selected camera stream and metadata.
- If camera id does not exist, return `404` with clear message.

### 4. Stream endpoint by id

- Route: `/cameras/:id/video.flv`
- Must provide live stream for the selected camera for VLC/external clients.
- Route should initialize camera connection on demand if not connected.

### 5. Browser optimized stream endpoint

- Route: `/cameras/:id/stream.flv`
- Must provide live stream optimized for browser playback (video only).
- Frontend pages (`/` and `/cameras/:id/stream`) must use this endpoint for embedded playback.

### 6. Configuration file for all cameras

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
  - `qualityProfile` (string, optional: `low` | `balanced` | `high`, default `balanced`)
  - `latencyProfile` (string, optional: `low` | `balanced`, default `balanced`)
  - `targetFps` (number, optional, range `5-30`, default `20`)
  - `resolution` (number, optional: `0` low, `1` high, default `1`)

### 7. On-demand connection strategy

- Camera stream session should start only when first viewer requests stream.
- Session should be reused while viewers exist.
- Session should be closed after inactivity timeout.

### 8. Lightweight architecture

- Backend: Express + TypeScript.
- Frontend: static files separated from backend source (`frontend/`), served by Express.
- No heavy frontend framework required.

### 9. Containerizable delivery

- Include Dockerfile and `.dockerignore`.
- Build and run app in container with environment-driven HTTP port and config path.

### 10. Camera management API

- `GET /api/cameras/config` returns camera configuration list without passwords.
- `POST /api/cameras` creates a new camera and persists config to `config/cameras.json`.
- `PUT /api/cameras/:id` updates camera config and persists changes.
- `DELETE /api/cameras/:id` removes camera config and disconnects active session.

### 11. Frontend architecture decision

- React migration is deferred for now to keep the app lightweight and avoid extra build/runtime overhead.
- Current implementation remains vanilla HTML/CSS/JS.
- React should be revisited when UI complexity grows significantly (multiple pages with shared complex state).

## Non-functional Requirements

- Keep CPU and memory usage low where possible.
- Handle camera offline/auth errors without crashing the process.
- Keep logs concise and useful for operations.

## API / Routes

- `GET /` -> dashboard HTML
- `GET /cameras` -> JSON list with runtime state
- `GET /cameras/:id/stream` -> camera page HTML
- `GET /cameras/:id/video.flv` -> camera FLV video+audio stream for VLC/external clients
- `GET /cameras/:id/stream.flv` -> camera FLV video-only stream for browser frontend playback
- `GET /health` -> health check JSON
- `GET /api/cameras/config` -> camera configs without password
- `POST /api/cameras` -> add camera
- `PUT /api/cameras/:id` -> update camera
- `DELETE /api/cameras/:id` -> remove camera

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
6. Browser playback in `/` and `/cameras/<id>/stream` remains live (non-static) using `/cameras/<id>/stream.flv`.
7. Dashboard settings panel can add and remove cameras.
8. Camera quality and latency profile can be configured and persisted.
