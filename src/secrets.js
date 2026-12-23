import fsp from "node:fs/promises";
import path from "node:path";

const MANAGED_KEYS = new Set(["openaiApiKey", "cloudflareTunnelToken", "httpTtsApiKey"]);

export function createSecretStore({ dataRoot, safeStorage = null }) {
  const filePath = path.join(dataRoot, "secrets.json");
  let cache = {};
  let loaded = false;

  function canEncrypt() {
    try {
      return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === "function" && safeStorage.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  function encodeValue(plain) {
    if (canEncrypt()) {
      const buf = safeStorage.encryptString(plain);
      return { enc: "safeStorage", data: buf.toString("base64") };
    }
    return { enc: "local-plain-cli", data: Buffer.from(plain, "utf8").toString("base64") };
  }

  function decodeValue(entry) {
    if (!entry) return "";
    if (typeof entry === "string") return entry;
    if (entry.enc === "safeStorage" && entry.data) {
      if (!canEncrypt()) return "";
      try {
        return safeStorage.decryptString(Buffer.from(entry.data, "base64"));
      } catch {
        return "";
      }
    }
    if (entry.enc === "local-plain-cli" && entry.data) {
      try {
        return Buffer.from(entry.data, "base64").toString("utf8");
      } catch {
        return "";
      }
    }
    return "";
  }

  async function load() {
    try {
      const raw = JSON.parse(await fsp.readFile(filePath, "utf8"));
      cache = {};
      if (raw && typeof raw === "object") {
        for (const key of MANAGED_KEYS) {
          if (raw[key]) cache[key] = raw[key];
        }
      }
    } catch {
      cache = {};
    }
    loaded = true;
  }

  async function persist() {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    const serialized = `${JSON.stringify(cache, null, 2)}\n`;
    const tmpPath = `${filePath}.tmp`;
    await fsp.writeFile(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    await fsp.rename(tmpPath, filePath);
    try {
      await fsp.chmod(filePath, 0o600);
    } catch {
      // Ignore chmod issues on exFAT/Windows volumes.
    }
  }

  function get(key) {
    if (!loaded || !MANAGED_KEYS.has(key)) return "";
    return decodeValue(cache[key]);
  }

  function has(key) {
    return Boolean(get(key));
  }

  async function set(key, value) {
    if (!MANAGED_KEYS.has(key)) return false;
    const trimmed = String(value ?? "").trim();
    if (!trimmed) {
      delete cache[key];
    } else {
      cache[key] = encodeValue(trimmed);
    }
    await persist();
    return true;
  }

  function summary() {
    const out = {};
    for (const key of MANAGED_KEYS) {
      out[key] = has(key);
    }
    return {
      encrypted: canEncrypt(),
      has: out,
    };
  }

  return {
    filePath,
    load,
    get,
    has,
    set,
    summary,
  };
}
