---
id: 0030
title: Security review of the Phase 0 platform
role: security-reviewer
status: review
owner: claude
size: M
depends_on: [0008, 0009, 0013, 0014, 0016, 0017]
touches:
  - tickets/phase-0/0030-security-review-phase0.md
must_not_touch:
  - packages/**
  - games/**
  - docs/**
  - .claude/**
  - tickets/phase-0/*.md except this file
read_first:
  - CLAUDE.md
  - docs/SECURITY-AND-MODERATION.md
  - docs/TESTING.md
  - .claude/rules/server-security.md
  - .claude/rules/protocol-and-validation.md
  - docs/ARCHITECTURE.md
---

## Goal
An independent, read-only review of the platform's trust boundaries (hidden state, input validation, rate limits, moderation, identity) with concrete findings the owner can turn into follow-up tickets before anything is deployed.

## Context
- The reviewer role is read-only (`tools: Read, Grep, Glob, Bash`): it may run tests and scripts but edits nothing except this ticket's own handoff section. Findings are written in the handoff; the owner or a `ticket-author` run turns them into tickets (the seed asked for findings as tickets; this is the closest a read-only role can do, noted in `tickets/INDEX.md`).
- Review scope: leak tests (is every hidden field covered, incl. placeholder `viewFor`, room view, `welcome`, errors, timing and id-ordering side channels), frame pipeline order in both adapters, per-connection and per-IP limits, name/text filter robustness, token handling (generation strength, comparison, storage, logging), room-code scanning exposure, kick finality, host spoofing, intent actor derivation, plugin exception containment, DO storage contents, wrangler config exposure.
- Ticket 0016 (Node adapter) may still be blocked on owner approval; if so review it as 'not reviewed' and say so.

## Non-goals
- No fixes, no new code. No deploy-time infrastructure review beyond reading `wrangler.jsonc`.

## Acceptance criteria
- [ ] For each scope item above the handoff records: what was checked, how (file and test or command), and a verdict `pass` / `finding` / `not reviewed`. Proof: handoff table-free list.
- [ ] Every finding has severity (blocker / should-fix / note), exact file and line, a reproduction (command or test sketch) and a suggested follow-up ticket title and size. Proof: handoff.
- [ ] Reviewer reran `pnpm typecheck && pnpm lint && pnpm test` and the placeholder leak tests and pasted the tails; and tried at least 5 hostile inputs by hand against a running adapter (oversized frame, wrong version, forged identity field, replayed token after kick, duplicate-name join) with results. Proof: handoff.
- [ ] Blocker findings are copied to the 'open questions' list the owner reads in `tickets/INDEX.md` by proposing the exact line to add (the reviewer does not edit INDEX). Proof: handoff.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Treat this as the gate for 0031: if a blocker exists the deploy ticket stays blocked.

## Verification commands
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
**Independence caveat:** this role is meant to be a separate reviewer, but the same agent session that wrote 0013-0018 ran this review (no subagent was authorised). Treat it as a self-review; the owner may want a fresh `security-reviewer` run over the same scope. I edited nothing outside this section.

- What changed: only this handoff section.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (server 192 tests, web 41). Leak tests rerun by name (`-t "leak|never carry|do not mark"`): 5 passed (placeholder leak tests, `sockets never carry other viewers' data`, `do sockets never carry other viewers' data`, `game views do not mark bots`).

**Hostile inputs tried by hand against a running Node adapter** (`PORT=8802 tsx src/adapters/node/main.ts`, scripted client, results as observed):
1. Oversized frame (5000 bytes): `error INVALID`, socket stays open. Pass.
2. Wrong protocol version (`v: 2`): `error INVALID`. Pass.
3. Forged identity: extra fields (`playerId`, `isHost`) on `join`: `error INVALID`; a player sending host-only `lock`: `error FORBIDDEN`; a `game` message carrying a forged `playerId`: `error INVALID` (strict schema); a player's token used with `role: host`: `error FORBIDDEN`. Pass.
4. Duplicate name join: same name, different case, and name plus a zero-width character: all `error INVALID`. Pass.
5. Kick then replay: kicked player received `kicked` and was closed (1000); replaying their token: `error NOT_FOUND`. Pass (but see note N3).
6. Malformed percent-encoding in the upgrade path (`/ws/%E0%A4%A`): **the server process died** (`URIError: URI malformed`). Finding F1.

**Scope items (what, how, verdict):**
- Hidden state leaks (placeholder `viewFor`, room view, `welcome`, errors, id ordering): read `games/placeholder/server/{plugin,view}.ts`, ran the leak tests above; answer ids are assigned after the shuffle (`plugin.ts:52-53`) so ids carry no submit order; `welcome.token` only in the joiner's reply (tested over real sockets and fake DO sockets); errors carry typed codes only. Verdict: pass.
- Frame pipeline order in both adapters: `adapters/node/server.ts` `onFrame` and `adapters/do/room-host.ts` `message`: binary reject, size cap, ping, JSON, envelope/schema, bucket, room; same order, both tested. Pass.
- Per-connection and per-IP limits: pass for Node and Worker (tests `join scan is rate limited`, `ip limiter rejects over limit`). Gaps: F3.
- Name and text filter robustness: ran 18 names through `checkName`. Finding F2.
- Token handling: 24 random bytes from Web Crypto (`node/server.ts` `newToken`, `do/env.ts`), constant-time comparison (`room/lobby.ts:21-26`), tokens never logged (log entries carry event, room code, typed code only; plugin errors log no message, `game-runner.ts:80-88`); stored in plaintext in DO storage (N1). Pass with note.
- Room-code scanning: 24^4 (about 331k) codes; unknown codes 404 with per-IP limits (Node `scanLimiter`, Worker `IP_LIMITER`); malformed codes never reach a Durable Object. Pass with note N2.
- Kick finality: token dead after kick (test above); a kicked player can re-join as a new player with a fresh name unless the host locks the room. Note N3.
- Host spoofing: host admission needs the 24-byte host token; a player token as host is refused (hand test 3). Pass.
- Intent actor derivation: actor is taken from the connection's identity in `room/game-runner.ts`; the client's `playerId` is rejected by the strict schema (hand test 3). Pass.
- Plugin exception containment: tests in `game-runner.test.ts` and `bots.test.ts` (throwing plugin, throwing bot policy, 3-strike end). Pass.
- DO storage contents: `room-store.ts` stores `{state, createdAt, lastActiveAt}`; state includes player tokens (N1) and no other secrets. Pass with note.
- Wrangler config: `packages/server/wrangler.jsonc` holds no secrets or tokens (grep empty); the extra `tsconfig` key and `ratelimits` binding are as recorded in 0017. Pass.
- Ticket 0016 was done, so it was reviewed (not 'not reviewed').

**Findings:**
- **F1 (blocker): one unauthenticated request crashes the Node server.** `packages/server/src/adapters/node/server.ts:411`, `decodeURIComponent(match[1])` inside the `upgrade` handler throws `URIError` on `/ws/%E0%A4%A`; nothing catches it and `main.ts` has no `uncaughtException` handler, so the process exits. Repro: `new WebSocket('ws://127.0.0.1:8802/ws/%E0%A4%A')`, then `POST /api/rooms` gets ECONNREFUSED (done above). The same call at `packages/server/src/adapters/do/router.ts:42` throws in the Worker (an error response for that request, no crash, but it is unhandled). Suggested fix: validate the raw segment against the room-code pattern without decoding, or wrap in try/catch and answer 404, plus a regression test in both adapters. Follow-up ticket: "Reject malformed room-code paths without throwing (Node and Worker)", size S. It matters for local dev and e2e (a crash looks like a flaky test) and is a trivial denial of service if the Node adapter is ever exposed; the Worker is not exposed to the crash.
- **F2 (should-fix): the name filter misses look-alike scripts and width variants.** `packages/server/src/lib/text-filter.ts:44-47` folds with `NFD` and strips marks but not compatibility forms or confusables. Observed: `ѕhit` and `shіt` (Cyrillic ѕ and і) and fullwidth `ＳＨＩＴ` are accepted (`{"ok":true}`); leetspeak, spacing, dots, case, repeated letters and zero-width characters are caught. Suggested fix: NFKC before folding, then a small confusables map for Cyrillic and Greek look-alikes; or restrict names to a script allow-list (Latin plus common accents) and reject mixed scripts. Follow-up: "Harden name filter against homoglyphs and width variants", size S. Also over-blocks `Dick Van Dyke`; the owner's word-list review (already flagged in 0009) should decide that.
- **F3 (should-fix): the Durable Object has no cap or deadline for unjoined sockets.** `packages/server/src/adapters/do/room-host.ts:110` (`accept`) takes any number of sockets for a known code; the Node adapter closes unjoined sockets after 10 s (`node/server.ts:347-349`), the DO cannot use `setTimeout`. Neither adapter caps concurrent connections per IP. An attacker who knows a room code can hold many idle sockets (each is a billed connection request and counts toward the object's 32,768 socket limit). Suggested fix: refuse new sockets above a small multiple of `maxPlayers` per room for unjoined connections, and fold join deadlines into the single alarm (already proposed in 0017). Follow-up: "Cap and expire unjoined sockets in the Room object", size S-M.
- **N1 (note):** player and host tokens are stored in clear in Durable Object storage (`room-store.ts`, inside `RoomState`). Acceptable for Phase 0 (storage is private to the object); storing a hash would limit damage from a storage-read bug. Follow-up optional: size S.
- **N2 (note):** room codes appear in structured logs (`roomCode`); the code is a join key, so treat logs as sensitive and keep them out of public dashboards.
- **N3 (note):** kick is not a ban; the kicked player can immediately join as a new player (hand test 5c). If the owner wants bans, that is a product decision (lock the room, or ban by token fingerprint).
- **N4 (note):** a human can choose a name such as `Bot Barry`'s family (`Bot Bea`) and blur the bot disclosure from 0015; reserving the prefix `Bot ` in the filter would close it. Include in the F2 ticket.
- **N5 (note):** `main.ts` of the Node adapter has no `uncaughtException` or `unhandledRejection` handler; it should log and exit cleanly. Include in the F1 ticket.

- **Open-questions line proposed for `tickets/INDEX.md` (blocker F1):** `- Blocker from 0030: one malformed /ws/<code> request crashes the Node adapter (server.ts:411); fix before any shared or public use of the Node adapter. 0031 (deploy) stays blocked until the F1 ticket is done and the F2/F3 tickets are accepted or deferred by the owner.`
- Decisions and deviations: I did not fix anything (read-only role). The review was run by the author of the code (see the caveat at the top).
- Follow-up tickets proposed: F1 (S), F2 including N4 (S), F3 (S-M), N1 (S, optional), N5 folded into F1.
