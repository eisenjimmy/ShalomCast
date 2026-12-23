import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { findCloudflaredBinary } from "./asset-manager.js";

function killPidTreeSync(pid) {
  if (!pid || !Number.isFinite(pid)) return;
  if (process.platform === "win32") {
    try {
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    return;
  }
  try { process.kill(pid, "SIGTERM"); } catch {}
}

export class TunnelManager {
  constructor({ dataRoot, targetPort = 49161 }) {
    this.dataRoot = dataRoot;
    this.targetPort = targetPort;
    this.pidFile = path.join(dataRoot, "cloudflared.pid");
    this.proc = null;
    this.status = {
      state: "stopped", // stopped | starting | running | error
      mode: null,       // named | quick
      url: "",
      pid: null,
      lastError: null,
      binaryPath: null,
    };
    this._reapStalePid();
  }

  _reapStalePid() {
    try {
      const raw = fs.readFileSync(this.pidFile, "utf8").trim();
      const pid = Number(raw);
      if (pid > 1) {
        killPidTreeSync(pid);
      }
      fs.unlinkSync(this.pidFile);
    } catch {
      // No stale PID file.
    }
  }

  _writePid(pid) {
    try {
      fs.mkdirSync(this.dataRoot, { recursive: true });
      fs.writeFileSync(this.pidFile, `${pid}\n`, "utf8");
    } catch {}
  }

  _clearPid() {
    try { fs.unlinkSync(this.pidFile); } catch {}
  }

  getStatus() {
    const bin = findCloudflaredBinary(this.dataRoot);
    return {
      ...this.status,
      installed: Boolean(bin),
      binaryPath: bin,
    };
  }

  async start({ mode = "named", token = "", publicUrl = "" } = {}) {
    await this.stop();
    const bin = findCloudflaredBinary(this.dataRoot);
    if (!bin) {
      throw new Error("cloudflared is not installed yet. Download it in Settings → Live Translation.");
    }

    const args = mode === "quick"
      ? ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${this.targetPort}`]
      : ["tunnel", "--no-autoupdate", "run", "--token", String(token || "").trim()];

    if (mode !== "quick" && !String(token || "").trim()) {
      throw new Error("Cloudflare Tunnel token is required for permanent domain mode.");
    }

    this.status = {
      state: "starting",
      mode,
      url: mode === "named" ? String(publicUrl || "").trim() : "",
      pid: null,
      lastError: null,
      binaryPath: bin,
    };

    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    this.proc = child;
    this.status.pid = child.pid;
    this._writePid(child.pid);

    const onLog = (chunk) => {
      const text = chunk.toString("utf8");
      if (mode === "quick") {
        const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(text);
        if (match) {
          this.status.url = match[0];
          this.status.state = "running";
        }
      } else if (/Registered tunnel connection|Connection .* registered/i.test(text)) {
        this.status.state = "running";
      }
      if (/ERR |error=/i.test(text) && this.status.state !== "running") {
        this.status.lastError = text.trim().split(/\r?\n/).pop().slice(0, 180);
      }
    };

    child.stdout.on("data", onLog);
    child.stderr.on("data", onLog);
    child.once("exit", (code) => {
      if (this.proc === child) {
        this.proc = null;
        this._clearPid();
        if (this.status.state !== "stopped") {
          this.status.state = code === 0 ? "stopped" : "error";
          this.status.pid = null;
          if (code !== 0 && !this.status.lastError) {
            this.status.lastError = `cloudflared exited with code ${code}`;
          }
        }
      }
    });

    child.once("error", (err) => {
      if (this.proc === child) {
        this.proc = null;
        this._clearPid();
        this.status.state = "error";
        this.status.pid = null;
        this.status.lastError = err.message;
      }
    });

    return this.getStatus();
  }

  async stop() {
    const child = this.proc;
    this.proc = null;
    this.status.state = "stopped";
    this.status.pid = null;
    this.status.lastError = null;
    this._clearPid();
    if (!child) return;

    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      child.once("exit", done);
      try {
        if (process.platform === "win32") {
          killPidTreeSync(child.pid);
        } else {
          child.kill("SIGTERM");
        }
      } catch {
        done();
      }
      setTimeout(() => {
        if (!settled) {
          try { child.kill("SIGKILL"); } catch {}
          done();
        }
      }, 2500);
    });
  }

  killSync() {
    const child = this.proc;
    this.proc = null;
    this._clearPid();
    if (child?.pid) killPidTreeSync(child.pid);
  }
}
