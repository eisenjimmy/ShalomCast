import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

export const STT_PACK_FILES = [
  {
    relPath: "silero-vad/model.onnx",
    url: "https://huggingface.co/onnx-community/silero-vad/resolve/e71cae966052b992a7eca6b17738916ce0eca4ec/onnx/model.onnx",
    expectedBytes: 2243022,
    sha256: "a4a068cd6cf1ea8355b84327595838ca748ec29a25bc91fc82e6c299ccdc5808",
  },
  {
    relPath: "moonshine-base-ko/config.json",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/92350120e7de2923f25d67d4c573024e69e1acd3/config.json",
    expectedBytes: 988,
    sha256: "49c6883cc1555da31bb02936e76708366431875ba29a99d165c69f9a536b445d",
  },
  {
    relPath: "moonshine-base-ko/tokenizer.json",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/92350120e7de2923f25d67d4c573024e69e1acd3/tokenizer.json",
    expectedBytes: 3761751,
    sha256: "ad3a2ceb0e84e4da57451d86fa337f8116dcff5f5d106434f8aa0b0de89718b9",
  },
  {
    relPath: "moonshine-base-ko/encoder_model_quantized.onnx",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/92350120e7de2923f25d67d4c573024e69e1acd3/onnx/encoder_model_quantized.onnx",
    expectedBytes: 20656286,
    sha256: "f64b4fcca08b072907e3c5f3176728753eb2aeb57bcf575b6d22a80094ab1338",
  },
  {
    relPath: "moonshine-base-ko/decoder_model_merged_quantized.onnx",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/92350120e7de2923f25d67d4c573024e69e1acd3/onnx/decoder_model_merged_quantized.onnx",
    expectedBytes: 42752973,
    sha256: "cd4bd94a83ac508c6dd78d7d513a525ce8e5b099cecc26156e1a952a0a8f80df",
  },
];

export function sttModelsDir(dataRoot) {
  return path.join(dataRoot, "models", "live-stt");
}

export function isSttPackReadySync(dataRoot) {
  const baseDir = sttModelsDir(dataRoot);
  for (const item of STT_PACK_FILES) {
    try {
      const st = fs.statSync(path.join(baseDir, item.relPath));
      if (!st.isFile() || st.size !== item.expectedBytes) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function isSttPackReady(dataRoot) {
  const baseDir = sttModelsDir(dataRoot);
  for (const item of STT_PACK_FILES) {
    try {
      const st = await fsp.stat(path.join(baseDir, item.relPath));
      if (!st.isFile() || st.size !== item.expectedBytes) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function computeSha256(filePath) {
  const hash = crypto.createHash("sha256");
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

export async function downloadFileResumable(url, destPath, onBytes = () => {}, spec = {}) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  const tmp = destPath + ".tmp";
  let offset = (await fsp.stat(tmp).catch(() => null))?.size || 0;
  if (!spec.expectedBytes || offset !== spec.expectedBytes) {
    let res = await fetch(url, { headers: offset ? { Range: "bytes=" + offset + "-" } : {} });
    if (res.status === 416) {
      await res.body?.cancel();
      res = await fetch(url);
    }
    if (!res.ok || !res.body) throw new Error("Download failed (HTTP " + res.status + ")");
    if (res.status !== 206) offset = 0;
    else if (!res.headers.get("content-range")?.startsWith("bytes " + offset + "-")) {
      await res.body.cancel();
      throw new Error("Invalid download range");
    }
    const total = spec.expectedBytes || (Number(res.headers.get("content-length")) || 0) + offset;
    let received = offset;
    await pipeline(res.body, async function* (chunks) {
      for await (const chunk of chunks) {
        received += chunk.length;
        onBytes(received, total);
        yield chunk;
      }
    }, fs.createWriteStream(tmp, { flags: offset ? "a" : "w" }));
  }
  const bytes = (await fsp.stat(tmp)).size;
  const sha256 = await computeSha256(tmp);
  if (!bytes || (spec.expectedBytes && bytes !== spec.expectedBytes) || (spec.sha256 && sha256 !== spec.sha256)) {
    await fsp.rm(tmp, { force: true });
    throw new Error("File verification failed: " + path.basename(destPath));
  }
  await fsp.rename(tmp, destPath);
  return { bytes, sha256 };
}

export async function downloadSttPack(dataRoot, onProgress = () => {}) {
  const baseDir = sttModelsDir(dataRoot);
  await fsp.mkdir(baseDir, { recursive: true });
  const totalFiles = STT_PACK_FILES.length;
  let completedFiles = 0;
  let totalBytesReceived = 0;
  const totalExpectedBytes = STT_PACK_FILES.reduce((sum, f) => sum + (f.expectedBytes || 0), 0);

  for (const item of STT_PACK_FILES) {
    const destPath = path.join(baseDir, item.relPath);
    let alreadyOk = false;
    try {
      const st = await fsp.stat(destPath);
      if (st.isFile() && st.size === item.expectedBytes && await computeSha256(destPath) === item.sha256) {
        alreadyOk = true;
        totalBytesReceived += st.size;
      }
    } catch {
      alreadyOk = false;
    }

    if (alreadyOk) {
      completedFiles += 1;
      onProgress({
        file: item.relPath,
        status: "skipped",
        completedFiles,
        totalFiles,
        totalBytesReceived,
        totalExpectedBytes,
      });
      continue;
    }

    const baseBytes = totalBytesReceived;
    onProgress({
      file: item.relPath,
      status: "downloading",
      completedFiles,
      totalFiles,
      totalBytesReceived,
      totalExpectedBytes,
    });

    const result = await downloadFileResumable(item.url, destPath, (fileRecv, fileTotal) => {
      onProgress({
        file: item.relPath,
        status: "downloading",
        completedFiles,
        totalFiles,
        fileReceivedBytes: fileRecv,
        fileTotalBytes: fileTotal || item.expectedBytes || 0,
        totalBytesReceived: baseBytes + fileRecv,
        totalExpectedBytes,
      });
    }, item);

    totalBytesReceived = baseBytes + (result.bytes || 0);
    completedFiles += 1;
    onProgress({
      file: item.relPath,
      status: "verified",
      sha256: result.sha256,
      completedFiles,
      totalFiles,
      totalBytesReceived,
      totalExpectedBytes,
    });
  }

  return baseDir;
}

export function findCloudflaredBinary(dataRoot) {
  const exeName = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
  const candidates = [
    path.join(dataRoot, "bin", exeName),
    "/opt/homebrew/bin/cloudflared",
    "/usr/local/bin/cloudflared",
  ];
  for (const cand of candidates) {
    try {
      const st = fs.statSync(cand);
      if (st.isFile() && st.size > 0) return cand;
    } catch {
      // Continue.
    }
  }
  const pathEnv = process.env.PATH || "";
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const cand = path.join(dir, exeName);
    try {
      const st = fs.statSync(cand);
      if (st.isFile() && st.size > 0) return cand;
    } catch {
      // Continue.
    }
  }
  return null;
}

function cloudflaredDownloadSpec() {
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  if (process.platform === "darwin") {
    return {
      url: `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-${arch}.tgz`,
      archive: true,
      exeName: "cloudflared",
    };
  }
  if (process.platform === "win32") {
    return {
      url: `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-${arch === "arm64" ? "amd64" : arch}.exe`,
      archive: false,
      exeName: "cloudflared.exe",
    };
  }
  return {
    url: `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`,
    archive: false,
    exeName: "cloudflared",
  };
}

export async function downloadCloudflared(dataRoot, onProgress = () => {}) {
  const spec = cloudflaredDownloadSpec();
  const binDir = path.join(dataRoot, "bin");
  await fsp.mkdir(binDir, { recursive: true });
  const destBin = path.join(binDir, spec.exeName);

  if (!spec.archive) {
    onProgress({ status: "downloading", file: spec.exeName });
    await downloadFileResumable(spec.url, destBin, (recv, total) => {
      onProgress({ status: "downloading", file: spec.exeName, receivedBytes: recv, totalBytes: total });
    });
    if (process.platform !== "win32") {
      await fsp.chmod(destBin, 0o755);
    }
    onProgress({ status: "done", file: destBin });
    return destBin;
  }

  const archivePath = path.join(binDir, "cloudflared.tgz");
  onProgress({ status: "downloading", file: "cloudflared.tgz" });
  await downloadFileResumable(spec.url, archivePath, (recv, total) => {
    onProgress({ status: "downloading", file: "cloudflared.tgz", receivedBytes: recv, totalBytes: total });
  });

  onProgress({ status: "extracting", file: spec.exeName });
  await new Promise((resolve, reject) => {
    const child = spawn("tar", ["-xzf", archivePath, "-C", binDir], { stdio: "ignore" });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exited with code ${code}`))));
  });
  await fsp.unlink(archivePath).catch(() => {});
  await fsp.chmod(destBin, 0o755);
  onProgress({ status: "done", file: destBin });
  return destBin;
}

// --- Phase 2: Local TranslateGemma (4B / 12B) + llama-server ---------------

export const LLAMA_CPP_TAG = "b13662";

export const TRANSLATEGEMMA_MODELS = {
  "4b": {
    tier: "4b",
    label: "TranslateGemma 4B (Q4_K_M)",
    filename: "translategemma-4b-it.Q4_K_M.gguf",
    url: "https://huggingface.co/mradermacher/translategemma-4b-it-GGUF/resolve/d37868f759d2f817a43d28dd80cf9f982ffa62fd/translategemma-4b-it.Q4_K_M.gguf",
    expectedBytes: 2489909760,
    sha256: "81200d03e843d2ec1ece6eeafe7d13cb6e5211e1fcd336ade55790b683a08330",
  },
  "12b": {
    tier: "12b",
    label: "TranslateGemma 12B (Q4_K_M)",
    filename: "translategemma-12b-it.Q4_K_M.gguf",
    url: "https://huggingface.co/mradermacher/translategemma-12b-it-GGUF/resolve/41d7c8aa650b26791225ad9d0597e674e680da96/translategemma-12b-it.Q4_K_M.gguf",
    expectedBytes: 7300794112,
    sha256: "b7aac4b4be7ab0c49b6556c29c4467e74313df7f1e95d9f9676bb2adf0afa528",
  },
};

export function translatorModelsDir(dataRoot) {
  return path.join(dataRoot, "models", "live-translator");
}

export function getLocalTranslatorModelPath(dataRoot, tier = "4b") {
  const spec = TRANSLATEGEMMA_MODELS[tier === "12b" ? "12b" : "4b"];
  return path.join(translatorModelsDir(dataRoot), spec.filename);
}

export function isLocalTranslatorReadySync(dataRoot, tier = "4b") {
  const filePath = getLocalTranslatorModelPath(dataRoot, tier);
  try {
    const st = fs.statSync(filePath);
    return st.isFile() && st.size === TRANSLATEGEMMA_MODELS[tier].expectedBytes;
  } catch {
    return false;
  }
}

export async function isLocalTranslatorReady(dataRoot, tier = "4b") {
  const filePath = getLocalTranslatorModelPath(dataRoot, tier);
  try {
    const st = await fsp.stat(filePath);
    return st.isFile() && st.size === TRANSLATEGEMMA_MODELS[tier].expectedBytes;
  } catch {
    return false;
  }
}

export async function downloadLocalTranslatorModel(dataRoot, tier = "4b", onProgress = () => {}) {
  const spec = TRANSLATEGEMMA_MODELS[tier === "12b" ? "12b" : "4b"];
  const destPath = getLocalTranslatorModelPath(dataRoot, spec.tier);
  if (await isLocalTranslatorReady(dataRoot, spec.tier)) {
    const st = await fsp.stat(destPath);
    onProgress({ status: "skipped", file: spec.filename, receivedBytes: st.size, totalBytes: st.size });
    return destPath;
  }
  onProgress({ status: "downloading", file: spec.filename, receivedBytes: 0, totalBytes: spec.expectedBytes });
  const result = await downloadFileResumable(spec.url, destPath, (recv, total) => {
    onProgress({
      status: "downloading",
      file: spec.filename,
      receivedBytes: recv,
      totalBytes: total || spec.expectedBytes,
    });
  }, spec);
  onProgress({ status: "verified", file: spec.filename, sha256: result?.sha256, receivedBytes: result?.bytes || 0, totalBytes: spec.expectedBytes });
  return destPath;
}

function findFileRecursive(rootDir, targetName, maxDepth = 4) {
  if (maxDepth < 0) return null;
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const ent of entries) {
    const full = path.join(rootDir, ent.name);
    if (ent.isFile() && ent.name === targetName) return full;
    if (ent.isDirectory()) {
      const hit = findFileRecursive(full, targetName, maxDepth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

export function findLlamaServerBinary(dataRoot) {
  const exeName = process.platform === "win32" ? "llama-server.exe" : "llama-server";
  if (process.env.SHALOMCAST_LLAMA_SERVER) {
    try {
      const st = fs.statSync(process.env.SHALOMCAST_LLAMA_SERVER);
      if (st.isFile() && st.size > 0) return process.env.SHALOMCAST_LLAMA_SERVER;
    } catch {}
  }
  const managedHit = findFileRecursive(path.join(dataRoot, "bin", "llama"), exeName);
  if (managedHit) return managedHit;

  for (const cand of [`/opt/homebrew/bin/${exeName}`, `/usr/local/bin/${exeName}`]) {
    try {
      const st = fs.statSync(cand);
      if (st.isFile() && st.size > 0) return cand;
    } catch {}
  }
  const pathEnv = process.env.PATH || "";
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const cand = path.join(dir, exeName);
    try {
      const st = fs.statSync(cand);
      if (st.isFile() && st.size > 0) return cand;
    } catch {}
  }
  return null;
}

function llamaServerDownloadSpec() {
  const tag = LLAMA_CPP_TAG;
  const base = `https://github.com/ggml-org/llama.cpp/releases/download/${tag}`;
  if (process.platform === "darwin") {
    const arch = process.arch === "arm64" ? "arm64" : "x64";
    return { url: `${base}/llama-${tag}-bin-macos-${arch}.tar.gz`, archive: "tgz", exeName: "llama-server" };
  }
  if (process.platform === "win32") {
    const arch = process.arch === "arm64" ? "arm64" : "x64";
    return { url: `${base}/llama-${tag}-bin-win-cpu-${arch}.zip`, archive: "zip", exeName: "llama-server.exe" };
  }
  return { url: `${base}/llama-${tag}-bin-ubuntu-x64.tar.gz`, archive: "tgz", exeName: "llama-server" };
}

export async function downloadLlamaServer(dataRoot, onProgress = () => {}) {
  const existing = findLlamaServerBinary(dataRoot);
  if (existing) {
    onProgress({ status: "skipped", file: path.basename(existing) });
    return existing;
  }
  const spec = llamaServerDownloadSpec();
  const binDir = path.join(dataRoot, "bin", "llama");
  await fsp.mkdir(binDir, { recursive: true });
  const archiveName = spec.archive === "zip" ? "llama-server.zip" : "llama-server.tar.gz";
  const archivePath = path.join(binDir, archiveName);

  onProgress({ status: "downloading", file: archiveName, receivedBytes: 0, totalBytes: 0 });
  await downloadFileResumable(spec.url, archivePath, (recv, total) => {
    onProgress({ status: "downloading", file: archiveName, receivedBytes: recv, totalBytes: total });
  });

  onProgress({ status: "extracting", file: spec.exeName });
  if (spec.archive === "zip") {
    await new Promise((resolve, reject) => {
      const child = spawn("powershell", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -Path '${archivePath.replaceAll("'", "''")}' -DestinationPath '${binDir.replaceAll("'", "''")}' -Force`,
      ], { stdio: "ignore" });
      child.once("error", reject);
      child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`Expand-Archive exited with code ${code}`))));
    });
  } else {
    await new Promise((resolve, reject) => {
      const child = spawn("tar", ["-xzf", archivePath, "-C", binDir], { stdio: "ignore" });
      child.once("error", reject);
      child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exited with code ${code}`))));
    });
  }
  await fsp.unlink(archivePath).catch(() => {});

  const found = findLlamaServerBinary(dataRoot);
  if (!found) {
    throw new Error("llama-server binary not found after extracting archive.");
  }
  if (process.platform !== "win32") {
    await fsp.chmod(found, 0o755);
  }
  onProgress({ status: "done", file: found });
  return found;
}

export const WHISPER_MODEL = {
  filename: "ggml-large-v3-turbo-q5_0.bin",
  url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
  expectedBytes: 574041195,
  sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
};
const windowsWhisper = {
  url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip",
  expectedBytes: 9168428,
  sha256: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b",
};

export function getWhisperModelPath(root) {
  return path.join(sttModelsDir(root), "whisper-turbo", WHISPER_MODEL.filename);
}

export function findWhisperServerBinary(root) {
  const exe = process.platform === "win32" ? "whisper-server.exe" : "whisper-server";
  const folders = [
    path.join(root, "bin", "whisper", "Release"),
    path.join(root, "bin", "whisper"),
    path.join(process.resourcesPath || "", "whisper"),
    fileURLToPath(new URL("../../models/whisper/", import.meta.url)),
    "/opt/homebrew/bin", "/usr/local/bin", ...(process.env.PATH || "").split(path.delimiter),
  ];
  const candidates = [process.env.SHALOMCAST_WHISPER_SERVER, ...folders.filter(path.isAbsolute).map(dir => path.join(dir, exe))];
  return candidates.find(file => {
    if (!file) return false;
    try {
      if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return false;
      fs.accessSync(file, fs.constants.X_OK);
      return true;
    } catch {
      return false; // A PATH entry can be inaccessible on this machine.
    }
  }) || null;
}

export function whisperStatus(root) {
  const binary = findWhisperServerBinary(root);
  const vad = STT_PACK_FILES[0];
  const ready = Boolean(binary &&
    fs.statSync(path.join(sttModelsDir(root), vad.relPath), { throwIfNoEntry: false })?.size === vad.expectedBytes &&
    fs.statSync(getWhisperModelPath(root), { throwIfNoEntry: false })?.size === WHISPER_MODEL.expectedBytes);
  return { binary, ready, available: Boolean(binary) || (process.platform === "win32" && process.arch === "x64") };
}

export async function downloadWhisperPack(root, progress) {
  const info = whisperStatus(root);
  if (!info.available) throw new Error("This build does not include whisper-server.");
  const fetchPart = async (spec, file) => {
    const name = path.basename(file);
    progress({ file: name, status: "downloading", receivedBytes: 0, totalBytes: spec.expectedBytes });
    if (fs.statSync(file, { throwIfNoEntry: false })?.size === spec.expectedBytes &&
        await computeSha256(file) === spec.sha256) return;
    await downloadFileResumable(spec.url, file, (receivedBytes, totalBytes) =>
      progress({ file: name, receivedBytes, totalBytes }), spec);
  };
  if (!info.binary) {
    const dir = path.join(root, "bin", "whisper");
    const archive = path.join(dir, "server.zip");
    await fetchPart(windowsWhisper, archive);
    await new Promise((resolve, reject) => {
      const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        "Expand-Archive -LiteralPath $env:SC_ZIP -DestinationPath $env:SC_DIR -Force"],
      { env: { ...process.env, SC_ZIP: archive, SC_DIR: dir }, windowsHide: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("close", code => code === 0 ? resolve() : reject(new Error("Whisper extraction failed")));
    });
    await fsp.unlink(archive);
  }
  const vad = STT_PACK_FILES[0];
  await fetchPart(vad, path.join(sttModelsDir(root), vad.relPath));
  await fetchPart(WHISPER_MODEL, getWhisperModelPath(root));
  if (!whisperStatus(root).ready) throw new Error("Whisper installation incomplete.");
}
