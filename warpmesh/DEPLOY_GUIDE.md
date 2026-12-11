# WarpMesh Deployment & Launch Guide

This guide covers all four ways to run and deploy **WarpMesh**: local turnkey launch, Cloudflare Workers + Durable Objects signaling, Vercel frontend deployment, and Zero-Server Direct Pair mode.

---

## 1. Local Turnkey Launch

### Prerequisites
- **Node.js 20+** and **npm**

### Option A: macOS / Linux
```bash
chmod +x start.sh
./start.sh
```

### Option B: Windows (Command Prompt / PowerShell)
```bat
start.bat
```

### Option C: Manual npm Commands (All Platforms)
```bash
npm run install:all
npm run start:all
```

What happens on launch:
- `scripts/dev-launcher.mjs` starts the local WebSocket signaling server on `0.0.0.0:8787` and the Vite dev client on `0.0.0.0:5173`.
- Your local LAN/Wi-Fi IPv4 URLs are printed in the terminal so other devices on the same network can join immediately.
- Press `Ctrl+C` to stop both processes cleanly.
- To verify configs before running or packaging:
  ```bash
  node scripts/check-config.mjs
  ```

> **Optional local env setup:** Copy `client/.env.example` to `client/.env.local` if you want to override `VITE_SIGNALING_URL` or configure custom `VITE_TURN_*` servers locally.

---

## 2. Cloudflare Workers + Durable Objects Signaling Deployment

Each WarpMesh room maps to a dedicated `WarpMeshRoom` Durable Object (`signaling-server/src/worker-cloudflare.ts`, configured in `signaling-server/wrangler.toml`) using the WebSocket Hibernation API.

### Step 1: Install dependencies & authenticate with Cloudflare
```bash
cd signaling-server
npm install
npx wrangler login
```

### Step 2: Deploy the Worker
```bash
npx wrangler deploy
```
*(Alternatively, run `npm run deploy:cf` inside `signaling-server/`.)*

Wrangler will print your deployed Worker URL, for example:
```text
https://warpmesh-signaling.<your-subdomain>.workers.dev
```
Your WebSocket signaling URL for the frontend is:
```text
wss://warpmesh-signaling.<your-subdomain>.workers.dev
```

### Step 3: Verify the deployment
```bash
curl https://warpmesh-signaling.<your-subdomain>.workers.dev/health
```
Expected response:
```json
{"status":"ok","service":"warpmesh-signaling-cf","runtime":"cloudflare-workers-durable-objects","turnEnabled":false}
```

### Optional: Enable Cloudflare Calls TURN Relay
For peers behind strict symmetric NATs or corporate firewalls, configure Cloudflare TURN secrets on the Worker:
```bash
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_API_TOKEN
```

> **Alternative Signaling Host (Render):** You can also deploy `signaling-server/` as a Docker web service using the root `render.yaml` Blueprint (`healthCheckPath: /health`) and use `wss://<your-service>.onrender.com/ws` as `VITE_SIGNALING_URL`.

---

## 3. Vercel Frontend Deployment (`client/`)

Static hosts like Vercel do not run persistent WebSocket servers. Point `VITE_SIGNALING_URL` to your deployed Cloudflare Worker (or Render signaling server) so the client does not attempt to connect to `wss://<your-app>.vercel.app/ws`.

`client/vercel.json` is already included to rewrite all routes (`/(.*)`) to `/index.html` so `/r/<roomId>` and `/room/<roomId>` deep links never 404.

### Option A: Vercel Dashboard (Git Integration)
1. Import the repository into Vercel and set:
   - **Root Directory:** `client`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. Go to **Project Settings → Environment Variables** and add:
   - `VITE_SIGNALING_URL` = `wss://warpmesh-signaling.<your-subdomain>.workers.dev`
   - *(Optional)* `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`
3. Trigger a **Redeploy** so Vite bakes the environment variables into the production bundle.

### Option B: Vercel CLI
```bash
cd client
npm install
npx vercel login
npx vercel link
npx vercel env add VITE_SIGNALING_URL production
# Paste: wss://warpmesh-signaling.<your-subdomain>.workers.dev
npx vercel --prod
```

> **Runtime Override:** Even without rebuilding, users can override the signaling URL at runtime from the inline reconnection banner or **Settings** in the WarpMesh header.

---

## 4. Zero-Server Direct Pair (`WM1:` Offer/Answer) Mode

If you do not want to deploy or run any signaling server, WarpMesh supports fully serverless 1-to-1 WebRTC pairing via compact `WM1:` Offer/Answer codes with embedded ICE candidates, parallel DataChannels, and HMAC-SHA256 authentication.

### Host (Device A)
1. Open WarpMesh and click **Direct Pair (No Server)** in the header, banner, or pairing card.
2. Stay on the **Host** tab and click **Generate Offer Code**.
3. Wait a moment for ICE gathering to finish, then click **Copy** to copy the `WM1:...` Offer code.
4. Send the `WM1:...` Offer code to Device B over any chat app, email, or QR/clipboard tool.

### Joining Peer (Device B)
1. Open WarpMesh and click **Direct Pair (No Server)**.
2. Switch to the **Join** tab, paste Device A's `WM1:...` Offer code, and generate the Answer code.
3. Copy the resulting `WM1:...` Answer code and send it back to Device A.

### Complete the Connection (Device A)
1. Paste Device B's `WM1:...` Answer code into the **Answer** input on Device A's **Host** tab.
2. Click **Complete Pairing**. Both browsers establish a direct encrypted WebRTC DataChannel connection and can immediately transfer files, folders, and clipboard items with no signaling server involved.
