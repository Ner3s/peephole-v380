FROM node:20-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-bookworm-slim AS runtime
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY --from=build /app/build ./build
COPY frontend ./frontend
COPY config ./config

ENV PORT=4000
ENV CAMERAS_CONFIG_PATH=config/cameras.json
ENV CAMERA_IDLE_TIMEOUT_MS=45000

EXPOSE 4000
CMD ["node", "build/index.js"]
