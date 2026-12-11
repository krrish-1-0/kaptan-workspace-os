# My Website Profiles — Creator Hub

A fast, zero-dependency static launchpad collecting websites, web apps, and AI tools built by **Kaptan Krrish**.

## Features

- **Pinned Sites & Filtering:** Star any card to pin/unpin it, filter by `Pinned` or category, and search by title, URL, description, or tags.
- **Sorting & Layout Toggle:** Sort by `Pinned First`, `Name A-Z`, or `Category`, and switch between **Grid** and **Compact List** views.
- **Command Palette (`Ctrl+K` / `Cmd+K`):** Fuzzy-search and launch any website or run quick actions (`Toggle Theme`, `Add Website`, `Export sites.js`).
- **In-Browser Management:** Add, edit, or delete sites with an in-page confirmation modal, dark/light theme persistence, and one-click `sites.js` export.

## Project Structure

- `index.html` — Markup for the launchpad, modals, and command palette.
- `styles.css` — Responsive dark/light theme styles, grid & compact list layouts.
- `sites.js` — Profile configuration and the 14-site directory data (`window.PROFILE_CONFIG`, `window.MY_WEBSITES`).
- `app.js` — Filtering, sorting, pinning, command palette, theme toggling, and safe `localStorage` persistence.
- `vercel.json` — Static headers and clean SPA routing for Vercel deployment.

## Usage & Deployment

- **Local:** Open `index.html` directly in a browser or serve the folder with any static server (e.g., `npx serve .`).
- **Vercel:** Deploy the `MY WEBSITE PROFILES/` directory directly as a static site; `vercel.json` handles headers and clean URLs automatically.
