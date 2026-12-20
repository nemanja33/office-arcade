---
paths:
  - "packages/server/**"
---

# Errors and logging

- No exception may escape the room loop. Catch at the message handler and alarm handler, log with the room id and a code, and keep the room alive. An uncaught error in one handler must not corrupt state: apply state changes only after validation succeeds.
- Structured JSON logs (level, room id, event, code, counts). No `console.log` debugging left behind.
- Never log: reconnect tokens, secrets, hidden roles or private prompts, raw player-provided text, IP addresses beyond rate-limit counters. Escape anything user-derived if it must appear.
- Count invalid, oversized and rate-limited messages per connection; disconnect repeat offenders.
- Metrics worth emitting per room: players, phase, tick time, message rate, bytes out, duration. These feed the cost guard.
