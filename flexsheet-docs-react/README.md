# FlexSheet Docs (100% Frontend React App)

An auto-expanding, anti-squeeze Spreadsheet + Docs hybrid workspace that runs entirely in your browser with zero backend.

## Features
- **No Text Squeezing:** Cells automatically wrap and expand row height and column width (`Auto-Arrange ON`).
- **Unlimited Rows & Columns:** Add rows/columns anytime or press `Enter`/`Tab` at the edge of the sheet.
- **Docs Inside Excel:** Attach a full nested Document inside any cell (`/doc` or `+ Doc`), plus create dedicated **Doc Tabs** alongside spreadsheet tabs.
- **Slash Commands & Formatting:** Type `/` in any cell for `/bold`, `/italic`, `/strike`, `/doc`, `/sum`, `/avg`, `/date`, `/done`, `/progress`, `/row`, `/col`.
- **Live Formulas:** Supports `=SUM()`, `=AVG()`, `=MIN()`, `=MAX()`, `=COUNT()`, and arithmetic expressions.
- **Browser Persistence & Live Sync:** Auto-saves to `localStorage` and syncs live across browser tabs via `BroadcastChannel`.
- **Cross-Device Share & Multi-Format Export:** Export directly to **Excel (.xls)**, **PDF (.pdf)**, **CSV**, **TSV**, **Markdown (.md)**, **HTML**, and **JSON**, or share via embedded URL links / portable Share Codes.

## Run Locally on Your PC
1. Make sure you have [Node.js](https://nodejs.org/) (v18+) installed.
2. Open a terminal inside this folder and run:
   ```bash
   npm install
   npm run dev
   ```
3. Open the local URL shown in your terminal (usually `http://localhost:5173`).
