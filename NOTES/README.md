# ObsidianBoard

An infinite-canvas whiteboard and rich-text visual note-taking workspace built with **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS v4**. Runs 100% in the browser with instant local persistence and zero backend dependencies.

## Features

- **Infinite Canvas:** Smooth pan and zoom across an unbounded workspace with a live navigation HUD, multi-board sidebar with color tags, and z-index layering across strokes, shapes, and note cards.
- **4 Board Themes:**
  - **Pitch Black** (`#000000`) — OLED-ready dark canvas
  - **Chalkboard** (`#0F241D`) — Classic green slate
  - **Deep Slate** (`#12141D`) — Low-glare cool dark surface
  - **Clean Light** (`#FAFAFA`) — High-contrast daylight canvas
- **4 Grid Styles:** Switch seamlessly between **Solid**, **Dots**, **Graph**, and **Ruled** backgrounds.
- **Drawing & Presentation Tools:**
  - **Brushes:** Gel Pen, Chalk, and Highlighter with customizable stroke color, size, and opacity
  - **Shapes:** Rectangle, Ellipse, Triangle, Diamond, Line, Arrow, Curved Arrow, and Sticky
  - **Eraser:** Both **Stroke** (whole-element) and **Precision** erasing modes
  - **Laser Pointer:** Ephemeral fading trail for live walkthroughs and presentations
  - **Select & Hand Tools:** Multi-select, drag, and pan controls
- **5 Semantic Rich-Text Note Card Themes:** Place resizable, draggable rich-text cards (headings, lists, interactive checklists, callout boxes, inline code, and text highlights) color-coded by role:
  - **Cyan** — Main Concepts & Definitions
  - **Amber Gold** — Key Formulas & Must-Remember
  - **Emerald Green** — Examples, Solutions & Actions
  - **Coral Pink** — Questions, Warnings & Mistakes
  - **Electric Violet** — Summaries & Deep-Dive Notes
- **Undo / Redo History:** Full canvas and note-card state snapshots for rapid iteration.
- **Local Persistence:** Automatically saves boards, camera positions, strokes, and notes to `localStorage`.
- **Export & Backup:** Export boards as high-resolution **PNG** (dark or print-friendly light mode), **PDF** (dark or light via `jsPDF`), **JSON** workspace backups, or copy directly to the clipboard as an image.

## Tech Stack

- **UI:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Build & Lint:** Vite 8, Oxlint
- **Export:** HTML5 Offscreen Canvas, `jsPDF`

## Run Locally

Requires [Node.js](https://nodejs.org/) v18+.

```bash
npm install
npm run dev
```

Open the local development URL printed in your terminal (typically `http://localhost:5173`).

### Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server with HMR |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run Oxlint checks |

## Deploy to Vercel

This project includes a `vercel.json` configured for Single-Page Application (SPA) routing and security headers.

1. Push this repository to GitHub/GitLab/Bitbucket and import it in [Vercel](https://vercel.com), **or** deploy directly via the CLI:
   ```bash
   npx vercel --prod
   ```
2. Vercel auto-detects Vite:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
