---
paths:
  - "packages/server/**"
  - "games/*/server/**"
---

# Server security (full policy: docs/SECURITY-AND-MODERATION.md)

- Assume every client is hostile. Identity is a server-issued player id plus a private token; never trust an id, role or score sent by the client.
- Hidden information leaves only through `viewFor`. Look for side channels: error messages, message timing, id ordering, spawn positions, array order, field presence. Reveal-by-omission leaks too: send a fixed shape.
- Enforce limits server-side: players per room, message rate, payload size, intents per phase, tap/click rates, cursor speed.
- Moderation: names and all free text go through the filter; the family-friendly default is on. Host can kick and lock. Players can report.
- Room codes are not secrets of any value, but rate-limit join attempts per IP to blunt scanning.
- No third-party calls from room code. Dependencies need approval.
