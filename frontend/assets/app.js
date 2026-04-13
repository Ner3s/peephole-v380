const dashboardPlayers = [];

async function fetchCameras() {
  const response = await fetch("/cameras");
  if (!response.ok) {
    throw new Error("Unable to load cameras");
  }

  const data = await response.json();
  return data.cameras || [];
}

async function fetchCameraConfigs() {
  const response = await fetch("/api/cameras/config");
  if (!response.ok) {
    throw new Error("Unable to load camera configs");
  }

  const data = await response.json();
  return data.cameras || [];
}

async function addCamera(payload) {
  const response = await fetch("/api/cameras", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || "Failed to add camera");
  }
}

async function updateCamera(id, payload) {
  const response = await fetch(`/api/cameras/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || "Failed to update camera");
  }
}

async function deleteCamera(id) {
  const response = await fetch(`/api/cameras/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || "Failed to remove camera");
  }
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

function clearDashboardPlayers() {
  while (dashboardPlayers.length) {
    const player = dashboardPlayers.pop();
    cleanupPlayer(player);
  }
}

async function renderDashboard() {
  const container = document.getElementById("camera-grid");
  const template = document.getElementById("camera-card-template");

  if (!container || !template) {
    return;
  }

  clearDashboardPlayers();
  container.innerHTML = "";

  const cameras = await fetchCameras();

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
    if (player) {
      dashboardPlayers.push(player);
    }

    container.appendChild(clone);
  }
}

async function renderSettingsList() {
  const list = document.getElementById("settings-list");
  const template = document.getElementById("settings-item-template");

  if (!list || !template) {
    return;
  }

  list.innerHTML = "";
  const cameras = await fetchCameraConfigs();

  for (const camera of cameras) {
    const clone = template.content.cloneNode(true);
    const titleEl = clone.querySelector(".settings-item-title");
    const nameEl = clone.querySelector(".edit-name");
    const ipEl = clone.querySelector(".edit-ip");
    const portEl = clone.querySelector(".edit-port");
    const userEl = clone.querySelector(".edit-username");
    const passEl = clone.querySelector(".edit-password");
    const qualityEl = clone.querySelector(".edit-quality");
    const latencyEl = clone.querySelector(".edit-latency");
    const fpsEl = clone.querySelector(".edit-fps");
    const resolutionEl = clone.querySelector(".edit-resolution");
    const saveBtn = clone.querySelector(".save-camera");
    const removeBtn = clone.querySelector(".remove-camera");

    if (
      !titleEl ||
      !nameEl ||
      !ipEl ||
      !portEl ||
      !userEl ||
      !passEl ||
      !qualityEl ||
      !latencyEl ||
      !fpsEl ||
      !resolutionEl ||
      !saveBtn ||
      !removeBtn
    ) {
      continue;
    }

    titleEl.textContent = camera.id;
    nameEl.value = camera.name || "";
    ipEl.value = camera.ip || "";
    portEl.value = camera.port || 8800;
    userEl.value = camera.username || "";
    qualityEl.value = camera.qualityProfile || "balanced";
    latencyEl.value = camera.latencyProfile || "balanced";
    fpsEl.value = camera.targetFps || 20;
    resolutionEl.value = String(camera.resolution ?? 1);

    saveBtn.addEventListener("click", async () => {
      try {
        await updateCamera(camera.id, {
          name: nameEl.value || undefined,
          ip: ipEl.value,
          port: Number(portEl.value) || 8800,
          username: userEl.value,
          password: passEl.value || undefined,
          qualityProfile: qualityEl.value,
          latencyProfile: latencyEl.value,
          targetFps: Number(fpsEl.value) || 20,
          resolution: Number(resolutionEl.value) || 1,
        });
        await refreshDashboardAndSettings();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to save camera";
        window.alert(message);
      }
    });

    removeBtn.addEventListener("click", async () => {
      const shouldRemove = window.confirm(`Remove camera ${camera.id}?`);
      if (!shouldRemove) {
        return;
      }

      try {
        await deleteCamera(camera.id);
        await refreshDashboardAndSettings();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to remove camera";
        window.alert(message);
      }
    });

    list.appendChild(clone);
  }
}

async function refreshDashboardAndSettings() {
  await renderDashboard();
  await renderSettingsList();
}

function setupDashboardControls() {
  const openBtn = document.getElementById("open-settings");
  const closeBtn = document.getElementById("close-settings");
  const panel = document.getElementById("settings-panel");
  const addForm = document.getElementById("add-camera-form");

  openBtn?.addEventListener("click", () => {
    panel?.classList.remove("hidden");
  });

  closeBtn?.addEventListener("click", () => {
    panel?.classList.add("hidden");
  });

  addForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await addCamera({
        id: document.getElementById("camera-id").value,
        name: document.getElementById("camera-name").value || undefined,
        ip: document.getElementById("camera-ip").value,
        port: Number(document.getElementById("camera-port").value) || 8800,
        username: document.getElementById("camera-username").value,
        password: document.getElementById("camera-password").value,
        qualityProfile: document.getElementById("camera-quality").value,
        latencyProfile: document.getElementById("camera-latency").value,
        targetFps: Number(document.getElementById("camera-fps").value) || 20,
        resolution:
          Number(document.getElementById("camera-resolution").value) || 1,
      });
      addForm.reset();
      await refreshDashboardAndSettings();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to add camera";
      window.alert(message);
    }
  });

  window.addEventListener("beforeunload", () => {
    clearDashboardPlayers();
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
      setupDashboardControls();
      await refreshDashboardAndSettings();
      return;
    }

    if (page === "camera") {
      await renderSingleCamera();
    }
  } catch (err) {
    console.error(err);
  }
})();
