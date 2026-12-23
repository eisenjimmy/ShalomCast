import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { findLlamaServerBinary } from "./asset-manager.js";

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

export class LocalLlamaManager {
  constructor({ dataRoot, port = 49162 }) {
    this.dataRoot = dataRoot;
    this.port = Number(process.env.SHALOMCAST_LLAMA_PORT || port);
    this.pidFile = path.join(dataRoot, "llama-server.pid");
    this.proc = null;
    this.activeModelPath = "";
    this.startPromise = null;
    this.status = {
      state: "stopped", // stopped | starting | running | error
      pid: null,
      port: this.port,
      modelPath: "",
      lastError: null,
    };
    this._reapStalePid();
  }

  _reapStalePid() {
    try {
      const pid = Number(fs.readFileSync(this.pidFile, "utf8").trim());
      if (pid > 1) killPidTreeSync(pid);
      fs.unlinkSync(this.pidFile);
    } catch {
      // No stale PID.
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

  get baseUrl() {
    return `http://127.0.0.1:${this.port}`;
  }

  getStatus() {
    const bin = findLlamaServerBinary(this.dataRoot);
    return {
      ...this.status,
      installed: Boolean(bin),
      binaryPath: bin,
    };
  }

  async _waitForHealth(timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (!this.proc) throw new Error(this.status.lastError || "llama-server exited before becoming ready.");
      try {
        const res = await fetch(`${this.baseUrl}/health`);
        if (res.ok) return true;
      } catch {
        // Still booting/loading weights.
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    throw new Error("Timed out waiting for local llama-server to load TranslateGemma.");
  }

  async ensureRunning(modelPath) {
    if (!modelPath || !fs.existsSync(modelPath)) {
      throw new Error("TranslateGemma model file is missing. Download it in Settings → Live Translation.");
    }
    if (this.status.state === "running" && this.activeModelPath === modelPath && this.proc) {
      return this.baseUrl;
    }
    if (this.startPromise && this.activeModelPath === modelPath) {
      return this.startPromise;
    }

    const bin = findLlamaServerBinary(this.dataRoot);
    if (!bin) {
      throw new Error("llama-server is not installed yet. Click Download in Settings → Live Translation.");
    }

    this.startPromise = (async () => {
      await this.stop();
      this.activeModelPath = modelPath;
      this.status = {
        state: "starting",
        pid: null,
        port: this.port,
        modelPath,
        lastError: null,
      };

      const args = [
        "--model", modelPath,
        "--host", "127.0.0.1",
        "--port", String(this.port),
        "--ctx-size", "2048",
        "--parallel", "1",
        "--no-jinja",
        "--temp", "0.2",
        "--no-webui",
      ];

      // Run with cwd set to binary folder so Metal shaders and companion dylibs/DLLs resolve cleanly.
      const child = spawn(bin, args, {
        cwd: path.dirname(bin),
        stdio: ["ignore", "pipe", "pipe"],
      });
      this.proc = child;
      this.status.pid = child.pid;
      this._writePid(child.pid);

      const onLog = (chunk) => {
        const line = chunk.toString("utf8").trim().split(/\r?\n/).pop() || "";
        if (/error|failed/i.test(line) && this.status.state !== "running") {
          this.status.lastError = line.slice(0, 200);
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
              this.status.lastError = `llama-server exited with code ${code}`;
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

      await this._waitForHealth(90000);
      this.status.state = "running";
      return this.baseUrl;
    })().finally(() => {
      this.startPromise = null;
    });

    return this.startPromise;
  }

  async stop() {
    const child = this.proc;
    this.proc = null;
    this.activeModelPath = "";
    this.status.state = "stopped";
    this.status.pid = null;
    this.status.modelPath = "";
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
        if (process.platform === "win32") killPidTreeSync(child.pid);
        else child.kill("SIGTERM");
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
    this.activeModelPath = "";
    this._clearPid();
    if (child?.pid) killPidTreeSync(child.pid);
  }
}
