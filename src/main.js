import { app, BrowserWindow, clipboard, dialog, ipcMain, safeStorage, screen, session, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createAnnouncerService } from "./service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, "..");
const appIcon = path.join(appRoot, "build", process.platform === "win32" ? "icon.ico" : "icon.png");
const appName = "ShalomCast";
const defaultBounds = { width: 1180, height: 780 };

app.setName(appName);
app.setAppUserModelId("com.jimmypark.shalomcast");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

let mainWindow = null;
let service = null;
let boundsSaveTimer = null;
let lastKnownBounds = null;
let quitting = false;

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function windowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function sanitizeBounds(saved) {
  const bounds = { ...defaultBounds, ...saved };
  if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) return bounds;
  const visible = screen.getAllDisplays().some(({ workArea }) => {
    const overlapX = Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x);
    const overlapY = Math.min(bounds.y + bounds.height, workArea.y + workArea.height) - Math.max(bounds.y, workArea.y);
    return overlapX > 80 && overlapY > 40;
  });
  if (visible) return bounds;
  const { x, y, ...size } = bounds;
  return size;
}

function scheduleBoundsSave() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return;
  lastKnownBounds = mainWindow.getBounds();
  clearTimeout(boundsSaveTimer);
  boundsSaveTimer = setTimeout(() => {
    if (lastKnownBounds) writeJson(windowStatePath(), lastKnownBounds).catch(() => {});
  }, 250);
}

async function createWindow() {
  const savedBounds = sanitizeBounds(await readJson(windowStatePath(), defaultBounds));

  mainWindow = new BrowserWindow({
    ...defaultBounds,
    ...savedBounds,
    minWidth: 760,
    minHeight: 520,
    frame: false,
    resizable: true,
    movable: true,
    icon: appIcon,
    show: false,
    title: appName,
    backgroundColor: "#0d0f12",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.webContents.setAudioMuted(false);
  mainWindow.webContents.on("console-message", (_event, level, message) => {
    if (level >= 2) {
      console.warn(`[ShalomCast renderer:${level}] ${message}`);
    }
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("moved", scheduleBoundsSave);
  mainWindow.on("resized", scheduleBoundsSave);
  mainWindow.on("close", () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMaximized()) {
      lastKnownBounds = mainWindow.getBounds();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(service.url);
}

app.whenReady().then(async () => {
  if (process.platform === "darwin" && app.dock) {
    app.dock.setIcon(path.join(appRoot, "build", "icon.png"));
  }
  // Allow media and clipboard-write permissions so device labels and copy buttons work.
  const allowedPermissions = ["media", "audioCapture", "clipboard-sanitized-write"];
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return allowedPermissions.includes(permission);
  });
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.includes(permission));
  });

  try {
    service = await createAnnouncerService({
      appRoot,
      dataRoot: app.getPath("userData"),
      resourcesRoot: process.resourcesPath,
      safeStorage,
    });
    await service.start();
    await createWindow();
  } catch (err) {
    dialog.showErrorBox("ShalomCast failed to start", String(err?.message || err));
    app.exit(1);
    return;
  }

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow();
  });
});

app.on("window-all-closed", () => {
  app.quit();
});

process.on("SIGINT", () => app.quit());
process.on("SIGTERM", () => app.quit());
process.on("exit", () => {
  try {
    service?.killSync?.();
  } catch {
    // Ignore shutdown errors.
  }
});

app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  // Let the renderer finish pending script writes before stopping its HTTP service.
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
    return;
  }
  quitting = true;
  clearTimeout(boundsSaveTimer);
  const flushBounds = lastKnownBounds ? writeJson(windowStatePath(), lastKnownBounds) : Promise.resolve();
  Promise.allSettled([flushBounds, Promise.resolve(service?.stop())]).finally(() => app.exit(0));
});

ipcMain.handle("shalomcast:get-config", () => ({
  serviceUrl: service?.url,
  platform: process.platform,
  version: app.getVersion(),
}));

ipcMain.handle("shalomcast:minimize", () => {
  mainWindow?.minimize();
});

ipcMain.handle("shalomcast:toggle-maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle("shalomcast:close", () => {
  mainWindow?.close();
});

ipcMain.handle("shalomcast:toggle-top", () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(next, "floating");
  return next;
});

ipcMain.handle("shalomcast:open-text-file", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Import announcement script",
    properties: ["openFile"],
    filters: [{ name: "Text / Markdown", extensions: ["txt", "md"] }],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const filePath = result.filePaths[0];
  const content = await readFile(filePath, "utf8");
  const title = path.basename(filePath, path.extname(filePath));
  return { canceled: false, filePath, title, content };
});

ipcMain.handle("shalomcast:save-text-file", async (_event, options = {}) => {
  const text = typeof options.text === "string" ? options.text : "";
  const result = await dialog.showSaveDialog(mainWindow, {
    title: typeof options.title === "string" ? options.title : "Export script",
    defaultPath: typeof options.defaultPath === "string" ? options.defaultPath : "announcement.txt",
    filters: [{ name: "Text / Markdown", extensions: ["txt", "md"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  await writeFile(result.filePath, text, "utf8");
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle("shalomcast:save-binary-file", async (_event, options = {}) => {
  const b64 = typeof options.base64 === "string" ? options.base64 : "";
  const result = await dialog.showSaveDialog(mainWindow, {
    title: typeof options.title === "string" ? options.title : "Save file",
    defaultPath: typeof options.defaultPath === "string" ? options.defaultPath : "shalomcast-qr.png",
    filters: [{ name: "PNG Image", extensions: ["png"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  await writeFile(result.filePath, Buffer.from(b64, "base64"));
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle("shalomcast:select-audio-file", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select audio file",
    properties: ["openFile"],
    filters: [{ name: "Audio Files", extensions: ["wav", "mp3", "m4a", "ogg", "flac"] }],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return { canceled: false, filePath: result.filePaths[0] };
});

ipcMain.handle("shalomcast:open-external", (_event, url) => {
  if (typeof url === "string" && /^https?:\/\//.test(url)) {
    return shell.openExternal(url);
  }
  return null;
});

ipcMain.handle("shalomcast:copy-text", (_event, text) => {
  clipboard.writeText(String(text || ""));
  return true;
});
