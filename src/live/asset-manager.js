import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

export const STT_PACK_FILES = [
  {
    relPath: "silero-vad/model.onnx",
    url: "https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/model.onnx",
    expectedBytes: 2245000,
  },
  {
    relPath: "moonshine-base-ko/config.json",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/main/config.json",
    expectedBytes: 988,
  },
  {
    relPath: "moonshine-base-ko/tokenizer.json",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/main/tokenizer.json",
    expectedBytes: 3761751,
  },
  {
    relPath: "moonshine-base-ko/encoder_model_quantized.onnx",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/main/onnx/encoder_model_quantized.onnx",
    expectedBytes: 20656947,
  },
  {
    relPath: "moonshine-base-ko/decoder_model_merged_quantized.onnx",
    url: "https://huggingface.co/onnx-community/moonshine-base-ko-ONNX/resolve/main/onnx/decoder_model_merged_quantized.onnx",
    expectedBytes: 42781900,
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
      if (!st.isFile() || st.size === 0) return false;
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
      if (!st.isFile() || st.size === 0) return false;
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

async function downloadFileResumable(url, destPath, onBytes = () => {}) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp`;
  let existingBytes = 0;
  try {
    const st = await fsp.stat(tmpPath);
    if (st.isFile() && st.size > 0) existingBytes = st.size;
  } catch {
    existingBytes = 0;
  }

  const headers = {};
  if (existingBytes > 0) {
    headers.Range = `bytes=${existingBytes}-`;
  }

  const res = await fetch(url, { headers, redirect: "follow" });
  if (res.status === 416) {
    // Already fully downloaded in .tmp file.
    await fsp.rename(tmpPath, destPath);
    return existingBytes;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${path.basename(destPath)}`);
  }

  const append = res.status === 206 && existingBytes > 0;
  if (!append) existingBytes = 0;
  const contentLength = Number(res.headers.get("content-length") || 0);
  const totalBytes = append ? existingBytes + contentLength : contentLength;

  const writer = fs.createWriteStream(tmpPath, { flags: append ? "a" : "w" });
  let received = existingBytes;
  try {
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        if (!writer.write(value)) {
          await new Promise((resolve) => writer.once("drain", resolve));
        }
        received += value.byteLength;
        onBytes(received, totalBytes);
      }
    }
    await new Promise((resolve, reject) => {
      writer.end((err) => (err ? reject(err) : resolve()));
    });
  } catch (err) {
    writer.destroy();
    throw err;
  }

  await fsp.rename(tmpPath, destPath);
  const sha256 = await computeSha256(destPath);
  return { bytes: received, sha256 };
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
      if (st.isFile() && st.size > 0) {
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
    });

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
    url: "https://huggingface.co/mradermacher/translategemma-4b-it-GGUF/resolve/main/translategemma-4b-it.Q4_K_M.gguf",
    expectedBytes: 2490000000,
  },
  "12b": {
    tier: "12b",
    label: "TranslateGemma 12B (Q4_K_M)",
    filename: "translategemma-12b-it.Q4_K_M.gguf",
    url: "https://huggingface.co/mradermacher/translategemma-12b-it-GGUF/resolve/main/translategemma-12b-it.Q4_K_M.gguf",
    expectedBytes: 7300000000,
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
    return st.isFile() && st.size > 100 * 1024 * 1024;
  } catch {
    return false;
  }
}

export async function isLocalTranslatorReady(dataRoot, tier = "4b") {
  const filePath = getLocalTranslatorModelPath(dataRoot, tier);
  try {
    const st = await fsp.stat(filePath);
    return st.isFile() && st.size > 100 * 1024 * 1024;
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
  });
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
