import net from "node:net";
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

export class LocalModelServer {
  constructor({ dataRoot, port, name, findBinary, flags }) {
    this.name = name;
    this.findBinary = findBinary;
    this.flags = flags;
    this.dataRoot = dataRoot;
    this.port = Number(port);
    this.pidFile = path.join(dataRoot, name + ".pid");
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
      const record = JSON.parse(fs.readFileSync(this.pidFile, "utf8"));
      // A legacy number alone cannot identify a process. Never signal a reused PID.
      if (!record?.bin || record.bin !== this.findBinary(this.dataRoot) ||
          !Number.isInteger(record.pid) || record.pid < 2 || process.platform === "win32") return;
      const info = spawnSync("ps", ["-ww", "-p", String(record.pid), "-o", "ppid=,command="], { encoding: "utf8" });
      const expected = [record.bin, ...this._args(record.modelPath)].join(" ");
      if (info.stdout?.trim().replace(/^1\s+/, "") === expected && /^1\s+/.test(info.stdout.trim())) {
        killPidTreeSync(record.pid);
        fs.unlinkSync(this.pidFile);
      }
    } catch {
      // No stale PID.
    }
  }

  _args(model) {
    return ["--model", model, "--host", "127.0.0.1", "--port", String(this.port), ...this.flags];
  }

  _writePid(pid, bin) {
    try {
      fs.mkdirSync(this.dataRoot, { recursive: true });
      fs.writeFileSync(this.pidFile, JSON.stringify({ pid, bin, modelPath: this.activeModelPath }), "utf8");
    } catch {}
  }

  _clearPid(pid) {
    try {
      if (pid && JSON.parse(fs.readFileSync(this.pidFile, "utf8")).pid === pid) fs.unlinkSync(this.pidFile);
    } catch {}
  }

  get baseUrl() {
    return `http://127.0.0.1:${this.port}`;
  }

  getStatus() {
    const bin = this.findBinary(this.dataRoot);
    return {
      ...this.status,
      installed: Boolean(bin),
      binaryPath: bin,
    };
  }

  async _waitForHealth(timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (!this.proc) throw new Error(this.status.lastError || this.name + " exited before becoming ready.");
      try {
        const res = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(1500) });
        if (res.ok) return true;
      } catch {
        // Still booting/loading weights.
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    throw new Error(this.name + " startup timed out.");
  }

  async ensureRunning(modelPath) {
    if (!modelPath || !fs.existsSync(modelPath)) {
      throw new Error(this.name + " model file is missing.");
    }
    if (this.status.state === "running" && this.activeModelPath === modelPath && this.proc) {
      return this.baseUrl;
    }
    if (this.startPromise && this.activeModelPath === modelPath) {
      return this.startPromise;
    }

    const bin = this.findBinary(this.dataRoot);
    if (!bin) {
      throw new Error(this.name + " is not installed.");
    }

    if (this.startPromise) throw new Error(this.name + " is starting.");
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

      const args = this._args(modelPath);
      await new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.once("error", reject);
        probe.listen(this.port, "127.0.0.1", () => probe.close(resolve));
      });
      // Run with cwd set to binary folder so Metal shaders and companion dylibs/DLLs resolve cleanly.
      const child = spawn(bin, args, {
        cwd: path.dirname(bin),
        stdio: ["ignore", "pipe", "pipe"],
      });
      this.proc = child;
      this.status.pid = child.pid;
      this._writePid(child.pid, bin);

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
          this._clearPid(child?.pid);
          if (this.status.state !== "stopped") {
            this.status.state = code === 0 ? "stopped" : "error";
            this.status.pid = null;
            if (code !== 0 && !this.status.lastError) {
              this.status.lastError = `${this.name} exited with code ${code}`;
            }
          }
        }
      });
      child.once("error", (err) => {
        if (this.proc === child) {
          this.proc = null;
          this._clearPid(child?.pid);
          this.status.state = "error";
          this.status.pid = null;
          this.status.lastError = err.message;
        }
      });

      await this._waitForHealth(90000);
      this.status.state = "running";
      return this.baseUrl;
    })().catch(async err => {
      await this.stop();
      this.status.state = "error";
      this.status.lastError = err.message;
      throw err;
    }).finally(() => {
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
    this._clearPid(child?.pid);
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
      }, 2500).unref();
    });
  }

  killSync() {
    const child = this.proc;
    this.proc = null;
    this.activeModelPath = "";
    this._clearPid(child?.pid);
    if (child?.pid) killPidTreeSync(child.pid);
  }
}

export class LocalLlamaManager extends LocalModelServer {
  constructor({ dataRoot, port = 49162 }) {
    super({ dataRoot, port: process.env.SHALOMCAST_LLAMA_PORT || port, name: "llama-server",
      findBinary: findLlamaServerBinary,
      flags: ["--ctx-size", "2048", "--parallel", "1", "--no-jinja", "--temp", "0.0", "--no-webui"] });
  }
}
