---
paths:
  - "packages/shared/**"
  - "packages/server/src/room/**"
  - "packages/server/src/adapters/**"
---

# Protocol and validation

- Every message is JSON with an envelope `{ v, t, ... }`; `v` is the protocol version, `t` the type. Reject unknown major versions with a typed error.
- Client → server are intents; server → client are `welcome`, `state` (the viewer's filtered view), `error`, `kicked`. Don't invent ad-hoc message shapes: add to `packages/shared` through a ticket.
- Order of checks for every inbound frame: size cap → parse JSON → zod schema → rate limit → state validation (phase, player, target, one-per-phase). Cheap checks first; a bad frame costs the sender only.
- Errors are typed codes (`INVALID`, `PHASE`, `FORBIDDEN`, `FULL`, `RATE_LIMITED`, `NOT_FOUND`), never free text or stack traces to the client.
- Cursor and input messages are state, not events; clamp, normalize and rate-limit them server-side.
- Tick games send sequence-numbered snapshots; clients tolerate drops and reordering.
- Text fields have max lengths and are normalized (trim, collapse whitespace, strip control characters) in the schema, then filtered by the moderation helper.
