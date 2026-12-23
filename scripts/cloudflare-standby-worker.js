/**
 * Cloudflare Standby Fallback Worker for ShalomCast Live Translation
 *
 * Attach this Worker as a route on your church domain (e.g. live.yalechurch.org/*)
 * sitting in front of your Cloudflare Zero Trust Named Tunnel.
 *
 * When the booth Mac Studio is offline or ShalomCast isn't running (502/503/530),
 * congregants who scan the permanent QR code in the bulletin see a calm dark-mode
 * "Waiting for Service" page instead of an ugly Cloudflare error. Once the booth
 * starts, the page automatically reloads into Live Translation.
 */

const STANDBY_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#121418">
    <title>Live Worship Translation</title>
    <style>
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        height: 100%;
        background: #121418;
        color: #f2f4f7;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Segoe UI", sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        text-align: center;
      }
      .card { max-width: 360px; display: grid; gap: 12px; justify-items: center; }
      .dot { width: 10px; height: 10px; border-radius: 50%; background: #3ecf8e; opacity: 0.7; animation: pulse 2.2s infinite; }
      @keyframes pulse { 0%, 100% { opacity: 0.9; transform: scale(1); } 50% { opacity: 0.35; transform: scale(0.92); } }
      h1 { margin: 4px 0 0; font-size: 22px; font-weight: 600; letter-spacing: -0.015em; }
      p { margin: 0; font-size: 14.5px; line-height: 1.55; color: #9aa3b2; }
      .ko { font-size: 13.5px; color: #7e8797; }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="dot" aria-hidden="true"></div>
      <h1>Waiting for Service</h1>
      <p>Live English subtitles and audio interpretation will appear automatically as soon as the worship service begins.</p>
      <p class="ko">주일 예배가 시작되면 자동으로 실시간 영어 자막과 통역 화면으로 전환됩니다.</p>
    </main>
    <script>
      setInterval(async () => {
        try {
          const r = await fetch("/health?t=" + Date.now(), { cache: "no-store" });
          if (r.ok) {
            const j = await r.json().catch(() => ({}));
            if (j && j.ok) location.reload();
          }
        } catch {}
      }, 5000);
    </script>
  </body>
</html>`;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const wantsHtml = (request.headers.get("accept") || "").includes("text/html") || url.pathname === "/" || url.pathname === "/listen";
    try {
      const response = await fetch(request);
      if (response.status === 502 || response.status === 503 || response.status === 521 || response.status === 522 || response.status === 530) {
        if (url.pathname === "/health") {
          return new Response(JSON.stringify({ ok: false, standby: true }), {
            status: 503,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        }
        if (wantsHtml) {
          return new Response(STANDBY_HTML, {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
          });
        }
      }
      return response;
    } catch {
      if (url.pathname === "/health") {
        return new Response(JSON.stringify({ ok: false, standby: true }), {
          status: 503,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      }
      return new Response(STANDBY_HTML, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  },
};
