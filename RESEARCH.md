# Research — `kaptan-workspace-os` (Kaptan Workspace OS)

**Date:** 2027-01-02  
**Category:** Multi-Module Browser Operating System / Creator Workspace Shell

## Design, UX & Engineering Insights
1. **Browser Workspace Shell Architecture (Linear, Raycast, Notion, Arc patterns):**
   - Keep navigation grounded in a tactile, high-contrast left rail on desktop (`220px` expanded / `64px` collapsed) with an explicit active indicator bar, and a clean horizontal dock on mobile (`< 768px`) with generous touch targets.
   - Distinguish the OS shell visually from the standalone `my-website-profiles` hub: use a distinct Warm Obsidian + Teal-Emerald (`#0f766e` / `#14b8a6`) precision palette with `Space Grotesk` display typography and `JetBrains Mono` technical metadata.
2. **Eliminating Runtime CSS-in-JS / Play CDN Overhead:**
   - Compiling Tailwind v3 utilities ahead-of-time into a minified static CSS file (`tailwind-compiled.css`, ~12–16 KB) removes the 400 KB Play CDN runtime compiler completely, cutting ~2.5s+ of render-blocking time and >1,000ms of Total Blocking Time.
   - Loading `lucide.min.js` with `defer` and Google Fonts non-blocking (`display=optional`) lets the shell render immediately with zero CLS.
3. **Accessibility & Keyboard-First Standards:**
   - Every icon/compact button (`#cmdPaletteBtn`, `#railToggleBtn`, `#themeToggleBtn`) and form control (`#siteSortSelect`) must have an explicit accessible name (`aria-label`).
   - Primary buttons and active filter pills must meet `>= 4.5:1` contrast (`#0f766e` with `#ffffff` ink = 5.4:1).
