# Cloudflare Tunnel & Standby Worker Setup (`live.yalechurch.org`)

Connect a permanent church subdomain (such as `live.yalechurch.org`) to **ShalomCast Live Translation** running on your booth Mac Studio so your printed bulletin QR code never changes—and congregants never see an ugly `502` error when the booth Mac is off.

---

## 1. Create a Named Tunnel (Cloudflare Zero Trust — Free)

1. Open [Cloudflare Zero Trust Dashboard](https://one.dash.cloudflare.com/) → **Networks** → **Tunnels** → **Create a tunnel**.
2. Choose **Cloudflared**, name it `shalomcast-booth`, and copy the **Tunnel Token** shown in the install command (`eyJ...`).
3. Under **Public Hostname**, add:
   - **Subdomain:** `live` (Domain: `yalechurch.org`)
   - **Service Type:** `HTTP`
   - **URL:** `127.0.0.1:49161`
     *(Important: always point to `49161`, the read-only listener server — never `49160`.)*

## 2. Configure ShalomCast

1. Open ShalomCast → **Settings (`설정`)** → **Live Translation (`실시간 통역`)**.
2. Fill in:
   - **Church Display Name:** e.g., `Yale Church Live`
   - **Permanent Public URL:** `https://live.yalechurch.org`
   - **Cloudflare Tunnel Token:** paste your token (stored encrypted via OS Keychain / `safeStorage`, never written to plaintext `settings.json`).
3. Click **`cloudflared` Download** if not already installed.
4. Click **Save Settings**, switch to the **`실시간 통역`** tab, and click **Start Tunnel** + **Save Bulletin QR (PNG)**.

## 3. Optional: Standby Fallback Worker (Eliminates Off-Hours 502 Errors)

1. In Cloudflare Dashboard → **Workers & Pages** → **Create Worker**.
2. Paste the contents of [`scripts/cloudflare-standby-worker.js`](../scripts/cloudflare-standby-worker.js) and deploy.
3. Under your Worker's **Settings → Triggers → Routes**, add:
   - Route: `live.yalechurch.org/*`
   - Zone: `yalechurch.org`

Now anyone who scans the bulletin QR code before service sees a calm dark **"Waiting for Service"** page that transitions automatically into Live Translation as soon as your booth Mac starts.

---

## 한국어 요약

1. Cloudflare Zero Trust → **Tunnels**에서 터널을 생성하고 **Public Hostname**을 `live.yalechurch.org` → `HTTP 127.0.0.1:49161` (읽기 전용 포트)로 연결합니다.
2. ShalomCast **`설정 → 실시간 통역`**에 공개 주소와 터널 토큰을 입력하고 저장합니다. *(토큰은 macOS 키체인/`safeStorage`로 암호화 저장됩니다.)*
3. Cloudflare **Workers**에 `scripts/cloudflare-standby-worker.js`를 붙여넣고 `live.yalechurch.org/*` 라우트에 연결하면, Mac Studio가 꺼져 있을 때도 502 에러 대신 대기 화면이 자동으로 뜹니다.
