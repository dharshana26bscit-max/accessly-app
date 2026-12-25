# accessly-app

**Accessly** is a modern, responsive, offline-first mobile web application (PWA) for local community accessibility. Users can explore neighbourhood accessibility feedback, complete a guided check-in audit, report local barriers, and track their saved places and contributor progress.

## Features

- **Explore (List & Interactive Map)**: Filter neighbourhood spots by area (*Maplewood*, *Riverside*, *Oakridge*) and accessibility features (step-free entry, wide doors, restrooms, sensory friendly, Braille/audio, transit, seating), inspect detailed notes, bookmark places, and confirm accuracy.
- **Quick Check-In Activity**: Guided 3-step accessibility audit for existing places or new custom spots, featuring live score calculation, barrier tags, optional tips, and instant results saved locally.
- **Community Feed & Barrier Alerts**: Browse real-time barrier reports, fixes, and check-ins, upvote helpful updates, post new alerts with severity levels, and mark barriers resolved.
- **Saved Progress & Display Accessibility**: Review audit history, bookmarked places, unlockable contributor badges, and live accessibility settings (dark theme, larger text, high contrast, reduced motion).

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run lint
```

> **Note:** All data persists offline in browser `localStorage`. No backend is required.
