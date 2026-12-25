import { createServer } from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");

export function createListenerServer({
  appRoot,
  host = "127.0.0.1",
  port = 49161,
  hlsBroadcaster,
  getSnapshot,
  getAudioWav = () => null,
  getAudioMp3 = () => null,
  getAnnouncementState = () => ({ state: "idle" }),
  getAnnouncementWav = () => null,
  getAnnouncementChime = async () => null,
}) {
  let server = null;
  let boundPort = null;
  const startedAt = Date.now();
  const sseClients = new Set();
  const announcementSseClients = new Set();
  let keepaliveTimer = null;

  function broadcastTo(clients, eventName, payload) {
    const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(clients)) {
      if (res.destroyed || res.writableEnded || res.writableLength > 65536) {
        try { res.destroy(); } catch {}
        clients.delete(res);
        continue;
      }
      try {
        res.write(chunk);
      } catch {
        clients.delete(res);
      }
    }
  }

  function broadcastSse(eventName, payload) {
    broadcastTo(sseClients, eventName, payload);
  }

  function broadcastAnnouncement(payload) {
    broadcastTo(announcementSseClients, "announcement", payload);
  }

  function sendRangedBuffer(req, res, buffer, contentType, cacheControl) {
    const total = buffer.length;
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
          res.writeHead(416, { "Content-Range": `bytes */${total}` });
          res.end();
          return;
        }
        const slice = buffer.subarray(start, end + 1);
        res.writeHead(206, {
          "Content-Type": contentType,
          "Content-Length": slice.length,
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": cacheControl,
        });
        res.end(req.method === "HEAD" ? undefined : slice);
        return;
      }
    }
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": total,
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
    });
    res.end(req.method === "HEAD" ? undefined : buffer);
  }

  async function serveHtml(res, filename) {
    const fullPath = path.join(publicDir, filename);
    const data = await fsp.readFile(fullPath);
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": data.length,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(data);
  }

  async function handleRequest(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain" });
      res.end("Method Not Allowed");
      return;
    }

    const reqUrl = new URL(req.url || "/", `http://${host}`);
    const pathname = reqUrl.pathname;

    if (pathname === "/" || pathname === "/listen") {
      return serveHtml(res, "listen.html");
    }

    if (pathname === "/subtitles") {
      return serveHtml(res, "subtitles.html");
    }

    if (pathname === "/announcements" || pathname === "/announcements-obs") {
      return serveHtml(res, "announcements.html");
    }

    if (pathname === "/announcements/events") {
      req.socket?.setNoDelay?.(true);
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-store, no-transform",
        "X-Accel-Buffering": "no",
        "Content-Encoding": "identity",
      });
      res.flushHeaders?.();
      res.write(`:${" ".repeat(2048)}\n\n`);
      res.write(`event: init\ndata: ${JSON.stringify(getAnnouncementState())}\n\n`);
      announcementSseClients.add(res);
      const cleanup = () => announcementSseClients.delete(res);
      req.on("close", cleanup);
      res.on("close", cleanup);
      res.on("error", cleanup);
      return;
    }

    const annWavMatch = /^\/announcements\/audio\/(\d+)\.wav$/.exec(pathname);
    if (annWavMatch) {
      const wav = getAnnouncementWav(annWavMatch[1]);
      if (!wav) {
        res.writeHead(404);
        res.end("Announcement audio not found");
        return;
      }
      return sendRangedBuffer(req, res, wav, "audio/wav", "public, max-age=60, immutable");
    }

    const annChimeMatch = /^\/announcements\/chime\/(intro|outro)$/.exec(pathname);
    if (annChimeMatch) {
      const file = await getAnnouncementChime(annChimeMatch[1]);
      if (!file?.buffer) {
        res.writeHead(404);
        res.end("Announcement chime not found");
        return;
      }
      return sendRangedBuffer(req, res, file.buffer, file.contentType || "application/octet-stream", "no-store");
    }

    if (pathname === "/health") {
      const snap = getSnapshot();
      const hls = hlsBroadcaster.getStats();
      const body = JSON.stringify({
        ok: true,
        mode: snap.mode,
        churchName: snap.churchName,
        listeners: sseClients.size,
        announcementClients: announcementSseClients.size,
        mp3Clients: hls.mp3Clients,
        segments: hls.segments,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(body);
      return;
    }

    if (pathname === "/feed") {
      const snap = getSnapshot();
      const body = JSON.stringify({
        ok: true,
        mode: snap.mode,
        firstAudioSeq: snap.firstAudioSeq,
        churchName: snap.churchName,
        utterances: snap.utterances.slice(-20),
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : body);
      return;
    }

    if (pathname === "/events") {
      req.socket?.setNoDelay?.(true);
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-store, no-transform",
        "X-Accel-Buffering": "no",
        "Content-Encoding": "identity",
      });
      res.flushHeaders?.();
      // 2 KB SSE padding comment flushes Cloudflare Tunnel / HTTP/2 proxy buffers immediately.
      res.write(`:${" ".repeat(2048)}\n\n`);
      const snap = getSnapshot();
      res.write(`event: init\ndata: ${JSON.stringify({
        mode: snap.mode,
        firstAudioSeq: snap.firstAudioSeq,
        churchName: snap.churchName,
        utterances: snap.utterances.slice(-15),
      })}\n\n`);
      sseClients.add(res);
      const cleanup = () => sseClients.delete(res);
      req.on("close", cleanup);
      res.on("close", cleanup);
      res.on("error", cleanup);
      return;
    }

    if (pathname === "/live.m3u8") {
      if (!hlsBroadcaster.running) hlsBroadcaster.start();
      const playlist = hlsBroadcaster.getPlaylist();
      const buf = Buffer.from(playlist, "utf8");
      res.writeHead(200, {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Content-Length": buf.length,
        "Cache-Control": "public, max-age=1",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : buf);
      return;
    }

    const segMatch = /^\/segments\/seg-(\d+)\.mp3$/.exec(pathname);
    if (segMatch) {
      const seg = hlsBroadcaster.getSegment(segMatch[1]);
      if (!seg) {
        res.writeHead(404);
        res.end("Segment not found");
        return;
      }
      return sendRangedBuffer(req, res, seg, "audio/mpeg", "public, max-age=60, immutable");
    }

    const mp3ClipMatch = /^\/audio\/(\d+)\.mp3$/.exec(pathname);
    if (mp3ClipMatch) {
      const mp3 = getAudioMp3(mp3ClipMatch[1]);
      if (!mp3) {
        res.writeHead(404);
        res.end("Audio not found");
        return;
      }
      return sendRangedBuffer(req, res, mp3, "audio/mpeg", "public, max-age=60, immutable");
    }

    const wavMatch = /^\/audio\/(\d+)\.wav$/.exec(pathname);
    if (wavMatch) {
      const wav = getAudioWav(wavMatch[1]);
      if (!wav) {
        res.writeHead(404);
        res.end("Audio not found");
        return;
      }
      return sendRangedBuffer(req, res, wav, "audio/wav", "public, max-age=60");
    }

    if (pathname === "/live.mp3") {
      if (!hlsBroadcaster.running) hlsBroadcaster.start();
      return hlsBroadcaster.attachMp3Client(req, res);
    }

    if (pathname === "/icon.png") {
      const iconPath = path.join(appRoot, "build", "icon.png");
      try {
        const st = await fsp.stat(iconPath);
        if (st.isFile()) {
          res.writeHead(200, {
            "Content-Type": "image/png",
            "Content-Length": st.size,
            "Cache-Control": "public, max-age=86400",
          });
          fs.createReadStream(iconPath).pipe(res);
          return;
        }
      } catch {
        // Fall through to 404.
      }
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
  }

  return {
    get port() {
      return boundPort;
    },
    get listenerCount() {
      return sseClients.size;
    },
    get url() {
      return boundPort ? `http://${host}:${boundPort}` : null;
    },
    broadcastSse,
    broadcastAnnouncement,
    async start() {
      if (server) return { host, port: boundPort, url: `http://${host}:${boundPort}` };
      // Fail-loud on EADDRINUSE: NEVER fall back to ephemeral port 0 (breaks permanent Cloudflare Tunnel).
      server = createServer((req, res) => {
        handleRequest(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(500);
          res.end("Internal Error");
        });
      });
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => resolve());
      });
      const addr = server.address();
      boundPort = addr.port;
      keepaliveTimer = setInterval(() => {
        for (const clients of [sseClients, announcementSseClients]) {
          for (const res of Array.from(clients)) {
            try {
              res.write(": ping\n\n");
            } catch {
              clients.delete(res);
            }
          }
        }
      }, 12000);
      if (typeof keepaliveTimer.unref === "function") keepaliveTimer.unref();
      return { host, port: boundPort, url: `http://${host}:${boundPort}` };
    },
    async stop() {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      for (const clients of [sseClients, announcementSseClients]) {
        for (const res of clients) {
          try { res.end(); } catch {}
        }
        clients.clear();
      }
      if (server) {
        const srv = server;
        server = null;
        await new Promise((resolve) => srv.close(() => resolve()));
      }
    },
  };
}
