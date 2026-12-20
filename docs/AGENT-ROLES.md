# Agent roles

Each ticket names a `role`. The role's full instructions are a Claude Code subagent file in `.claude/agents/<role>.md` (the single source of truth; this page is the index). A role tells the agent who it is, what it is expert in, what to read, and what it must never do. Tickets say *what* to do; roles and repo docs say *how we work*.

When spawning an agent for a ticket, the prompt is: "Take ticket `tickets/<phase>/<id>-<slug>.md`. Follow your role instructions and `docs/TICKETS.md`." Nothing more is needed; the ticket carries the brief.

## Roles
- `platform-engineer`: room Durable Object, room manager, adapters (DO and Node), `packages/shared` schemas and plugin interface, rate limiting. Senior TypeScript backend/real-time engineer.
- `angular-engineer`: the Angular app (lobby, host and phone shells, `RoomConnection`, view registry) and each game's `web/` components. Senior Angular developer: standalone components, signals, OnPush, accessibility.
- `game-engineer`: a game's `server/` rules, bots, content packs and tests. Pure, deterministic, test-first.
- `realtime-engineer`: tick loops, cursor streaming, interpolation, physics, latency handling, canvas rendering outside change detection.
- `qa-engineer`: writes and runs tests, e2e and browser verification, reviews tickets in `review`. Does not write feature code.
- `security-reviewer`: read-only. Reviews hidden-state leaks, input validation, moderation, rate limits. Reports findings; does not fix.
- `ticket-author`: breaks docs into tickets following `docs/TICKETS.md`. Writes only under `tickets/`.
- `phase0-ticket-author`: one-shot variant that writes the whole Phase 0 ticket set from a seed breakdown. Run once in its own session.

## Standing rules every role shares
These are in `CLAUDE.md` and `.claude/rules/`; roles do not restate them. Highlights: server is the referee, hidden info only via `viewFor`, no new dependencies without asking, no AI attribution lines, never touch files outside this repo folder.

## Adding or changing a role
Edit its file in `.claude/agents/`, keep the `description` short and action-oriented (it drives delegation), put detail in the body, and restrict `tools` to what the role needs. Record the reason in a ticket.
