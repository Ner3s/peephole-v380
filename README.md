# peephole-v380

Lightweight multi-camera V380 streaming app using Node.js + Express.

## Features

- Multi-camera support from a single config file.
- Dashboard at `/` with all cameras.
- Camera page by id at `/cameras/:id/stream`.
- Alias camera page by id at `/:id/stream`.
- Browser FLV endpoint by camera id at `/cameras/:id/stream.flv`.
- VLC/external FLV endpoint by camera id at `/cameras/:id/video.flv`.
- On-demand camera connection with idle auto-disconnect.
- Camera settings panel in dashboard for add/update/remove.
- Quality and latency profiles per camera.
- Frontend separated in `frontend/` and served by backend.
- Docker-ready.

## Configuration

Edit `config/cameras.json`:

```json
{
  "httpPort": 4000,
  "inactivityTimeoutMs": 45000,
  "cameras": [
    {
      "id": "cam-1",
      "name": "Entrada",
      "ip": "192.168.1.20",
      "port": 8800,
      "username": "admin",
      "password": "admin",
      "enabled": true,
      "qualityProfile": "balanced",
      "latencyProfile": "balanced",
      "targetFps": 20,
      "resolution": 1
    }
  ]
}
```

Quality and latency fields:

- `qualityProfile`: `low`, `balanced`, `high`
- `latencyProfile`: `low`, `balanced`
- `targetFps`: integer from 5 to 30
- `resolution`: `0` (low) or `1` (high)

## Run locally

```bash
npm install
npm run dev
```

Open:

- `http://localhost:4000/`

In dashboard, click `Manage Cameras` to:

- Add a new camera
- Edit camera fields and tuning
- Remove a camera

Browser pages (`/` and `/cameras/:id/stream`) use:

```text
http://<HOST>:<PORT>/cameras/<CAMERA_ID>/stream.flv
```

## Use stream in VLC

1. Start the app (`npm run dev` or `npm start`).
2. In VLC, go to `Media -> Open Network Stream`.
3. Use this URL format:

```text
http://<HOST>:<PORT>/cameras/<CAMERA_ID>/video.flv
```

Examples:

- `http://localhost:4000/cameras/cam-1/video.flv`
- `http://192.168.1.100:4000/cameras/cam-1/video.flv`

Optional audio-only stream URL:

```text
http://<HOST>:<PORT>/cameras/<CAMERA_ID>/audio.flv
```

## Build and run

```bash
npm run build
npm start
```

## Docker

```bash
docker build -t peephole-v380 .
docker run --rm -p 4000:4000 peephole-v380
```

Environment variables:

- `PORT` (default `4000`)
- `CAMERAS_CONFIG_PATH` (default `config/cameras.json`)
- `CAMERA_IDLE_TIMEOUT_MS` (default `45000`)

## Frontend Stack Decision

React migration is deferred for now. The current vanilla frontend was kept to minimize bundle size and runtime overhead while delivering camera management features.
