---
paths:
  - "**/*.routes.ts"
  - "packages/web/src/app/app.config.ts"
  - "packages/web/src/app/games/registry.ts"
---

# Routing and the game registry

- Routes: `/` (join or create), `/host/:code`, `/play/:code`. Features lazy-load with `loadChildren`/`loadComponent`.
- The game registry maps `gameId` to lazy `loadComponent(() => import('...'))` for the host and phone views. A game's code downloads only when that game starts. The set of game ids comes from the shared `GameManifest`s; never keep a second hand-written list.
- Guards redirect on a missing or expired room or token to the join page with a clear message; they never expose whether a room exists beyond what the server returns.
- Read route params with component `input()` binding (`withComponentInputBinding`) where available.
- Unknown game id or failed chunk load shows a recoverable error screen, not a blank page.
