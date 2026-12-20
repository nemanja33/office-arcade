---
id: 0032
title: Shell mocks (join, host lobby, phone shell, results)
role: angular-engineer
status: todo
owner:
size: M
depends_on: []
touches:
  - mocks/shell/**
  - mocks/index.html
must_not_touch:
  - packages/**
  - games/**
  - docs/**
read_first:
  - CLAUDE.md
  - docs/DESIGN.md
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
  - mocks/index.html
  - mocks/1-reply-all.html
---

## Goal
The platform shell has static HTML reference mocks, like the per-game ones, so the Angular shell tickets match a design instead of inventing one. The owner reviews them before any shell UI is built.

## Context
- The 11 existing mocks are per-game; there is none for the shell. Phase 0 shell UI tickets (0021, 0023, 0024, 0027) depend on this ticket and must match these mocks.
- Static HTML and CSS only (no JS framework, no dependencies, no build). Use the tokens and palette rules in `docs/DESIGN.md`; light and dark; plain CSS custom properties named as in DESIGN.md so 0019 can lift them.
- Files, all inside the new folder `mocks/shell/` (create it): `mocks/shell/join.html` (create/join page), `mocks/shell/host-lobby.html` (code, QR placeholder box, player list incl. a bot, kick, start; 0, 3 and 12 players), `mocks/shell/phone.html` (name entry, waiting, reconnecting), `mocks/shell/results.html` (host scoreboard and phone result). Link them from `mocks/index.html`.
- Copy tone per `docs/DESIGN.md`. Include the states the tickets need: empty, full room (12), error (bad code, room locked, room full), reconnecting.

## Non-goals
- No Angular code, no tokens file in `packages/web`, no per-game screens, no game selection screen (a later phase).

## Acceptance criteria
- [ ] The four mock files exist, open from `mocks/index.html` (add a Shell section linking to them), and work offline with no external requests. Proof: open each in a browser; network panel shows no external requests.
- [ ] Each mock is checked in a real browser at 375, 768 and 1440 px in light and dark, console clean, keyboard-operable, contrast per `docs/DESIGN.md`; screenshots attached to the handoff report.
- [ ] Every state listed in Context is visible in some mock. Proof: handoff lists state -> file/anchor.
- [ ] Ticket moves to `review`, not `done`: the owner approves the mocks (approval line added here by the owner) before dependents start.

## Verification commands
- Open `mocks/index.html` and each file in `mocks/shell/` in a browser at the three widths.

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
