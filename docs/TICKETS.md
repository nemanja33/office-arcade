# Tickets

Purpose: let many agents claim, work and close tasks without colliding. Repo-based first (decision pending on GitHub Issues / Linear later). One file per ticket in `tickets/`.

## File name
`tickets/<id>-<slug>.md`, ids zero-padded, e.g. `0003-room-durable-object.md`.

## Template
```markdown
---
id: 0003
title: Room Durable Object
status: todo        # todo | in-progress | review | done | blocked
owner:              # agent or person; empty until claimed
depends_on: [0001, 0002]
touches:            # the only files/dirs this ticket may edit
  - packages/server/src/room/**
---

## Goal
## Acceptance criteria
- [ ] ...
## Notes / links (docs, mocks)
```

## Rules for agents
1. Claim by setting `owner` and `status: in-progress` in your first commit. Do not start a ticket whose `depends_on` are not `done`.
2. Edit only paths listed in `touches`. Need something else? Open a new ticket or ask; do not edit it.
3. Changing `packages/shared` (schemas, `GamePlugin`) requires its own ticket and a `docs/DECISIONS.md` entry.
4. Done = acceptance criteria ticked, `pnpm typecheck && pnpm lint && pnpm test` green, UI checked in a browser if relevant, then `status: review`.
5. Small atomic commits, Conventional Commits, one ticket per branch: `feat/0003-room-do`.

## Ordering
Phase 0 platform tickets have no game dependencies; every game ticket depends on the Phase 0 interface tickets. See `docs/GAMES.md` for game order.
