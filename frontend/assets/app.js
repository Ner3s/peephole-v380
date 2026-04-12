async function fetchCameras() {
  const response = await fetch("/cameras");
  if (!response.ok) {
    throw new Error("Unable to load cameras");
  }

  const data = await response.json();
  return data.cameras || [];
}

function buildAbsoluteStreamUrl(cameraId, kind = "video") {
  let path = "video.flv";
  if (kind === "audio") {
    path = "audio.flv";
  } else if (kind === "browser") {
    path = "stream.flv";
  }
  return `${window.location.origin}/cameras/${encodeURIComponent(cameraId)}/${path}`;
}

async function copyTextToClipboard(text, buttonEl) {
  const originalText = buttonEl ? buttonEl.textContent : "";

  try {
    await navigator.clipboard.writeText(text);
    if (buttonEl) {
      buttonEl.textContent = "Copied";
      setTimeout(() => {
        buttonEl.textContent = originalText;
      }, 1200);
    }
  } catch (err) {
    if (buttonEl) {
      buttonEl.textContent = "Copy failed";
      setTimeout(() => {
        buttonEl.textContent = originalText;
      }, 1200);
    }
  }
}

function createPlayer(videoEl, streamUrl) {
  if (!window.flvjs || !window.flvjs.isSupported()) {
    videoEl.outerHTML = "<p>FLV playback is not supported in this browser.</p>";
    return null;
  }

  let destroyed = false;
  let recoveryAttempted = false;

  const player = window.flvjs.createPlayer(
    {
      type: "flv",
      isLive: true,
      url: streamUrl,
    },
    {
      enableWorker: false,
      enableStashBuffer: false,
      stashInitialSize: 128 * 1024,
      autoCleanupSourceBuffer: true,
      maxBufferDuration: 3,
      maxBufferSize: 3 * 1024 * 1024,
    },
  );

  player.attachMediaElement(videoEl);
  player.load();
  player.play().catch(() => {
    // Browsers may block autoplay on first load.
  });

  player.on(window.flvjs.Events.ERROR, () => {
    if (destroyed || recoveryAttempted) {
      return;
    }

    recoveryAttempted = true;
    setTimeout(() => {
      if (destroyed) {
        return;
      }

      try {
        player.unload();
        player.load();
        player.play().catch(() => {
          // Browsers may block autoplay during recovery.
        });
      } catch (_err) {
        // Let normal lifecycle cleanup handle it.
      }
    }, 400);
  });

  player.__markDestroyed = () => {
    destroyed = true;
  };

  return player;
}

function cleanupPlayer(player) {
  if (!player) {
    return;
  }

  if (typeof player.__markDestroyed === "function") {
    player.__markDestroyed();
  }

  player.pause();
  player.unload();
  player.detachMediaElement();
  player.destroy();
}

async function renderDashboard() {
  const container = document.getElementById("camera-grid");
  const template = document.getElementById("camera-card-template");

  if (!container || !template) {
    return;
  }

  const cameras = await fetchCameras();
  const players = [];

  for (const camera of cameras) {
    const clone = template.content.cloneNode(true);
    const nameEl = clone.querySelector(".camera-name");
    const metaEl = clone.querySelector(".camera-meta");
    const videoEl = clone.querySelector(".camera-video");
    const linkEl = clone.querySelector(".camera-link");
    const streamUrlEl = clone.querySelector(".stream-url");
    const copyButtonEl = clone.querySelector(".copy-url-button");

    if (
      !nameEl ||
      !metaEl ||
      !videoEl ||
      !linkEl ||
      !streamUrlEl ||
      !copyButtonEl
    ) {
      continue;
    }

    nameEl.textContent = camera.name || camera.id;
    metaEl.textContent = `${camera.ip} - ${camera.state}`;

    const streamUrl = `/cameras/${encodeURIComponent(camera.id)}/stream.flv`;
    const absoluteStreamUrl = buildAbsoluteStreamUrl(camera.id, "video");
    const pageUrl = `/cameras/${encodeURIComponent(camera.id)}/stream`;

    streamUrlEl.textContent = absoluteStreamUrl;
    copyButtonEl.addEventListener("click", () => {
      copyTextToClipboard(absoluteStreamUrl, copyButtonEl);
    });

    linkEl.href = pageUrl;
    const player = createPlayer(videoEl, streamUrl);
    players.push(player);

    container.appendChild(clone);
  }

  window.addEventListener("beforeunload", () => {
    for (const player of players) {
      cleanupPlayer(player);
    }
  });
}

async function renderSingleCamera() {
  const videoEl = document.getElementById("single-camera-video");
  const titleEl = document.getElementById("camera-title");
  const metaEl = document.getElementById("single-camera-meta");
  const urlEl = document.getElementById("single-camera-url");
  const copyButtonEl = document.getElementById("single-copy-url-button");

  if (!videoEl || !titleEl || !metaEl || !urlEl || !copyButtonEl) {
    return;
  }

  const parts = window.location.pathname.split("/").filter(Boolean);
  const cameraId =
    parts.length >= 2 && parts[0] === "cameras"
      ? decodeURIComponent(parts[1])
      : parts.length >= 1
        ? decodeURIComponent(parts[0])
        : "";
  if (!cameraId) {
    titleEl.textContent = "Camera not found";
    return;
  }

  const cameras = await fetchCameras();
  const camera = cameras.find((item) => item.id === cameraId);

  if (!camera) {
    titleEl.textContent = "Camera not found";
    metaEl.textContent = "Invalid id";
    return;
  }

  titleEl.textContent = camera.name || camera.id;
  metaEl.textContent = `${camera.ip} - ${camera.state}`;
  const absoluteStreamUrl = buildAbsoluteStreamUrl(cameraId, "video");
  urlEl.textContent = absoluteStreamUrl;
  copyButtonEl.addEventListener("click", () => {
    copyTextToClipboard(absoluteStreamUrl, copyButtonEl);
  });

  const player = createPlayer(
    videoEl,
    `/cameras/${encodeURIComponent(cameraId)}/stream.flv`,
  );
  window.addEventListener("beforeunload", () => {
    cleanupPlayer(player);
  });
}

(async () => {
  const page = document.body.dataset.page;

  try {
    if (page === "dashboard") {
      await renderDashboard();
      return;
    }

    if (page === "camera") {
      await renderSingleCamera();
    }
  } catch (err) {
    console.error(err);
  }
})();
