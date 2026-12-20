---
paths:
  - "packages/web/**"
  - "games/*/web/**"
---

# Rules for the Angular app and game views

- Angular, standalone components, signals, built-in control flow (`@if`, `@for`), `ChangeDetectionStrategy.OnPush`. No NgModules, no `any`, typed reactive forms.
- Shared state lives in services (`RoomConnection` and friends) exposed as signals. Components never open WebSockets and never contain game rules: render the view you are given, emit intents.
- Styles use tokens from `docs/DESIGN.md` only. Games theme by setting `--game-*` variables, never raw colors in components. Respect `prefers-reduced-motion`.
- Semantic HTML, keyboard-operable, visible focus, WCAG 2.2 AA. Handle loading, error, empty and success. Reconnecting and waiting states are real screens.
- Canvas or realtime views draw outside change detection and interpolate; use `requestAnimationFrame`, clean up on destroy.
- Phone UI: large targets (≥ 48 px), no hover reliance, no scrolling during play. Host UI: readable from across a room.
- Lazy-load each game's views via the registry; never import one game's web code from another or from the shell.
- Every UI change is verified in a real browser at 375 / 768 / 1440 px with screenshots in the handoff.
