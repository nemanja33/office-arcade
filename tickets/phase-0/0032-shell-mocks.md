---
id: 0032
title: Shell mocks (join, host lobby, phone shell, results)
role: angular-engineer
status: review
owner: claude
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
- What changed: new `mocks/shell/` with `shell.css` (shared tokens, same names and values as `docs/DESIGN.md` and `packages/web/src/styles/tokens.css`), `join.html`, `host-lobby.html`, `phone.html`, `results.html`; a Shell section added to `mocks/index.html`. Static HTML and CSS only, no JS, system fonts, no external requests. Screenshots (375 and 1440 px, light and dark): `tickets/phase-0/evidence/0032/`.
- Commands run and results: Playwright Chromium over a local static server, each of the five pages (index plus four mocks) at 375 / 768 / 1440 px in light and dark (30 runs): console errors 0, requests to any other origin 0, axe violations 0, no horizontal scroll, no button or input shorter than 40 px. Keyboard: every control is a native button, link or input with a visible focus ring from the token.
- State to file map: empty room (0 players) -> `host-lobby.html#empty`; 3 players with a bot, Away marker -> `host-lobby.html#three`; full room, 12 players, locked -> `host-lobby.html#twelve`; code entry -> `join.html#default`; bad code -> `join.html#bad-code`; room locked -> `join.html#locked`; room full -> `join.html#full`; creating and create failure -> `join.html#creating`; name entry -> `phone.html#name`; waiting -> `phone.html#waiting`; reconnecting -> `phone.html#reconnecting`; host away -> `phone.html#away`; removed by host -> `phone.html#removed`; host scoreboard -> `results.html#host`; phone result (second place and winner) -> `results.html#phone`.
- Decisions and deviations (please review these, they are what the owner approves):
  1. Visual idea: the shell stays calm and neutral; the one loud element is the room code, set huge and wide-spaced on a ticket stub with notched sides, with the join address above it and the QR placeholder below. It reads from across a room, and it echoes an arcade ticket.
  2. The palette and type are the ones already implemented by 0019, so the mocks and the built tokens agree.
  3. States are shown as stacked frames on one page with anchor links instead of interactive flows. Frames use container queries, so the host screen frames reflow like the real page will.
  4. Copy decisions to confirm: "Join room" and "Create a room" (the verb stays the same across the flow); "Remove" for kick (the button name includes the player for screen readers); bots are labelled `Bot` and named "Bot Barry" (matches 0015, which discloses bots in the player list); "Away" marks a player whose seat is being held; the seat hold message says 60 seconds (the server default).
  5. The host lobby shows "Start game" only; there is no game picker (out of scope, per the ticket). With 0 players it is disabled with a reason.
  6. Not covered, by design: per-game screens, lobby game selection.
- **Approval needed:** the ticket stays in `review`. The owner must add an approval line here before 0021, 0023, 0024 and 0027 start.
- Follow-up tickets proposed: none.
