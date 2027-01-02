# Redesign Plan — `kaptan-workspace-os` (Kaptan Workspace OS)

**Date:** 2027-01-02  
**Goal:** Full visual redesign + performance overhaul (47 → 90+ Perf, 81 → 95+ A11y, LCP 5.0s → <2.5s) while preserving 100% of all 5 modules and all 5 `localStorage` keys.

## 1. New Visual Identity (Full Redesign)
- **Theme:** Warm Obsidian & Teal-Emerald Precision Studio OS (Dark default + Architectural Paper Light mode).
  - Dark canvas `#080a0d`, rail `#0f1218`, elevated cards `#141821`, hover `#1b212e`, primary accent `#0f766e` (5.4:1 with `#fff`), bright highlight `#2dd4bf`, warm amber `#f59e0b` for pinned states.
  - Light canvas `#f3f5f8`, rail `#ffffff`, cards `#ffffff`, ink `#0f172a`, primary accent `#0f766e`.
- **Typography:** `Space Grotesk` (headings/brand/titles) + `Inter` (body) + `JetBrains Mono` (code, shortcuts, telemetry) via non-blocking `display=optional`.
- **Architectural Visual Upgrades:**
  - Elevated sidebar rail with luminous left active pill bar, crisp module icon badges, and refined status footer.
  - Redesigned **Studio Command Header** in Profiles view with crisp KPI strip, distinct color-accented **4-Module Quick Launchpad Cards**, and streamlined filter/search bar.
  - Upgraded card geometry (`14px` radius, hairline top highlight, smooth elevation on hover, clear action bar).
  - Improved mobile layout (`360px`) with clean wrap-free header and `>= 40px` touch targets.

## 2. Prioritized Engineering & UX Changes
1. **P1 (Critical — Performance):** Replace `<script src="https://cdn.tailwindcss.com/3.4.17"></script>` with pre-compiled minified `tailwind-compiled.css` + `defer` on `lucide.min.js` + non-blocking fonts. Target: Perf 47 → 95+, LCP 5.0s → < 1.8s.
2. **P2 (Critical — Full Visual Redesign):** Apply the complete Warm Obsidian / Teal-Emerald design system and redesigned shell/card/module styling in `os-theme.css` + `Kaptan_Workspace_OS.html`.
3. **P3 (High — Accessibility):** Fix `button-name` (`#cmdPaletteBtn`), `select-name` (`#siteSortSelect`), and `color-contrast` (`.btn-primary`, `.filter-tab.active .opacity-65`) to hit **100 / 100**.
4. **P4 (Medium — SEO & Security):** Add `og-card.svg`, `og:image`, `sitemap.xml`, `mobile-web-app-capable`, updated `robots.txt`, and hardened `vercel.json` headers.
