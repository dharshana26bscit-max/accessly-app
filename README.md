# accessly-app

**Accessly** is a modern, responsive, offline-first mobile web application (PWA) for local community accessibility. Users can explore neighbourhood accessibility feedback, complete a guided check-in audit, report local barriers, and track their saved places and contributor progress.

## Features

- **Explore (List & Interactive Map)**: Filter neighbourhood spots by area (*Maplewood*, *Riverside*, *Oakridge*) and accessibility features (step-free entry, wide doors, restrooms, sensory friendly, Braille/audio, transit, seating), inspect detailed notes, bookmark places, and confirm accuracy.
- **Quick Check-In Activity**: Guided 3-step accessibility audit for existing places or new custom spots, featuring live score calculation, barrier tags, optional tips, and instant results saved locally.
- **Community Feed & Barrier Alerts**: Browse real-time barrier reports, fixes, and check-ins, upvote helpful updates, post new alerts with severity levels, and mark barriers resolved.
- **Saved Progress & Display Accessibility**: Review audit history, bookmarked places, unlockable contributor badges, and live accessibility settings (dark theme, larger text, high contrast, reduced motion).

## Getting Started

Run the frontend and the Node.js + SQLite backend together:

```bash
npm install
npm run dev:full
```

Or run them separately in two terminals:

```bash
npm run server   # Starts REST API + SQLite DB on http://127.0.0.1:3001
npm run dev      # Starts Vite dev server with /api proxy
```

Demo verified accounts (auto-seeded into `server/data/accessly.db`):
- **Member (User Dashboard):** `maya@accessly.org` / `Accessly@2026`
- **Administrator (Admin Console):** `admin@accessly.org` / `Admin@2026`

Build for production:

```bash
npm run build
npm run lint
```

> **Note:** User accounts, OTP verification codes, `HttpOnly` sessions, lockout counters, and auth audit logs persist in SQLite (`server/data/accessly.db`). Neighbourhood place audits and display preferences stay saved locally in `localStorage`. Email delivery for 6-digit registration codes is simulated (returned in the UI and printed in the server terminal) because no SMTP provider is configured.
