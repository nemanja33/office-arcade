---
paths:
  - "packages/server/src/adapters/do/**"
  - "packages/server/wrangler.*"
---

# Durable Objects adapter

Verify every API detail against the current Cloudflare docs before use; these notes come from research, not memory of the SDK.

- Accept sockets with the Hibernation API (`ctx.acceptWebSocket`) and implement `webSocketMessage`, `webSocketClose`, `webSocketError` as class methods; no per-socket event listeners.
- Class fields reset when the object hibernates. Persist room state to storage (SQLite-backed) after every change and rehydrate in the constructor. Keep the constructor light and use `blockConcurrencyWhile` for async init.
- Per-connection data (player id, role) goes in the socket attachment (`serializeAttachment`); it is small and connection-scoped. Get live sockets with `getWebSockets()`; don't keep your own registry in a field.
- Timers are alarms (`storage.setAlarm`), not `setTimeout` (not durable across hibernation). One alarm at a time: schedule the next due event and reschedule in the handler.
- Use the platform auto-response for client pings so they don't wake the object. Never send server pings on an interval.
- Tick-based games intentionally keep the object awake; cap tick rate, room duration and players, and stop ticking when the round ends. Record tick time in handoffs.
- A room code maps to a room with `idFromName(code)`. Creation checks the room does not already exist; joins to unknown codes are rejected without creating one. Rooms clean up when empty.
- Migrations and bindings live in the wrangler config; changing the storage schema or migrations is an ask-first change. Use SQLite-backed classes for new objects.
- Never read or write secrets in code; use wrangler secrets/vars. `.dev.vars` is gitignored.
- Do not deploy unless the owner asks.
