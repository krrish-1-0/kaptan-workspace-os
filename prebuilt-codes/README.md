# Prebuilt Code Modules

Reusable, production-ready configuration templates, TypeScript utilities, and design tokens shared across the workspace projects (`NOTES`, `flexsheet-docs-react`, and `warpmesh`).

## Module Index

| File | Purpose | Key Highlights |
| --- | --- | --- |
| [`vercel-spa.json`](./vercel-spa.json) | Vercel SPA deployment config | Catch-all `index.html` rewrite, strict security headers (`nosniff`, `DENY`, HSTS, `Permissions-Policy`), and immutable `/assets/` caching |
| [`cloudflare-wrangler.toml`](./cloudflare-wrangler.toml) | Cloudflare Workers + Durable Objects config | WebSocket signaling worker binding (`ROOMS` → `WarpMeshRoom`), SQLite DO migration (`v1`), `nodejs_compat`, and TURN secret wiring |
| [`webrtc-striped-peer.ts`](./webrtc-striped-peer.ts) | 4-channel parallel WebRTC DataChannel pool | `buildRtcConfig` STUN/TURN helper + `StripedDataChannelPool` with least-buffered stripe selection and `bufferedAmountLowThreshold` backpressure |
| [`wmp1-binary-frame.ts`](./wmp1-binary-frame.ts) | 24-byte WMP1 binary protocol codec | Big-endian header (`"WMP1"` magic, `uint16` fileId/flags, `uint64` BigInt byte offset, `uint32` length & IEEE 802.3 CRC32) |
| [`cross-tab-sync.ts`](./cross-tab-sync.ts) | Cross-tab persistence React hook | `useCrossTabSync` combining debounced `localStorage` auto-save with `BroadcastChannel` (plus `storage` event fallback and loop prevention) |
| [`obsidian-glass-tokens.css`](./obsidian-glass-tokens.css) | Dark & light glassmorphism CSS tokens | 4 board canvas themes (`pitch-black`, `chalkboard`, `deep-slate`, `light`), 5 semantic note palettes, `.obsidian-glass` utilities, and reduced-transparency fallback |

## Quick Usage

- **Vercel SPA Deploy:** Copy `vercel-spa.json` to your frontend project root as `vercel.json`.
- **Cloudflare Signaling:** Copy `cloudflare-wrangler.toml` to your worker directory as `wrangler.toml`, then run `npx wrangler deploy`.
- **TypeScript Modules:** Drop `webrtc-striped-peer.ts`, `wmp1-binary-frame.ts`, or `cross-tab-sync.ts` directly into `src/utils/` or `src/hooks/` (zero external runtime dependencies beyond React for `cross-tab-sync.ts`).
- **Design Tokens:** Import `obsidian-glass-tokens.css` in your root stylesheet and toggle themes with `data-board-theme="pitch-black" | "chalkboard" | "deep-slate" | "light"` or `data-theme="dark" | "light"`.
