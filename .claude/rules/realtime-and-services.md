---
paths:
  - "packages/web/src/app/core/**"
  - "games/*/web/**"
---

# RoomConnection, services and realtime views

- `RoomConnection` (in `core/`) is the only code that opens a WebSocket. It owns: connect, private reconnect token in `localStorage`, exponential backoff, the latest filtered view as a signal, `send(intent)`, connection status as a signal.
- On reconnect it re-sends the token and the server replays the current view. Never assume the first message is the only one; never assume ordering across reconnects.
- Messages are parsed with the shared zod schemas before use; unknown or invalid messages are logged in dev and dropped.
- Services are `providedIn: 'root'` singletons or route-scoped; stateful logic lives in services, not components.
- Realtime views (cursors, race, blob, floor, NPC floor): render to canvas with `requestAnimationFrame`, interpolate between server snapshots (never snap), clamp to the arena, and cancel the frame loop on destroy. Stop drawing when nothing moves.
- Send cursor/input at a capped rate (~20 Hz), as state, in normalized 0-1 coordinates. The server rate-limits again; never rely on the client cap.
- Respect `prefers-reduced-motion` for decorative motion. Gameplay motion that is the game stays.
- No `setInterval` for game logic. Local timers are display-only countdowns driven by server time.
