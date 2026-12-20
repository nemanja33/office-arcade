---
id: 0023
title: Host lobby screen
role: angular-engineer
status: todo
owner:
size: M
depends_on: [0006, 0019, 0020, 0022]
touches:
  - packages/web/src/app/features/host/**
must_not_touch:
  - packages/web/src/app/core/**
  - packages/web/src/app/shared/**
  - packages/web/src/app/app.routes.ts
  - packages/web/src/styles/**
  - packages/shared/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/DESIGN.md
  - .claude/rules/angular-components.md
  - .claude/rules/signals-and-templates.md
  - .claude/rules/accessibility.md
  - .claude/rules/ui-verification.md
  - docs/ARCHITECTURE.md
---

## Goal
The host's TV or laptop shows the room code large, a join QR and link, the live player list, a game picker and a Start button, and lets the host kick players and lock the room.

## Context
- Replaces the stub `features/host/pages/host-page.ts` from 0003. Connects with `RoomConnection.connect({code, role:'host'})` using the stored host token; if no token exists, redirect to `/` with a message (never reveal whether the room exists beyond the server's reply).
- Lobby content only (phase `lobby`). A clearly marked `@switch (room().phase)` seam renders a `<!-- game outlet: 0025 -->` placeholder for `playing` and `results`; 0025 replaces it.
- Shows: code (very large, letter-spaced, `aria-label` spelling the letters), the join URL (`<origin>/play/<CODE>`) as visible text, the QR (0022), player list (name, connected/disconnected as text, bot marker), counts "n of max players", `Lock room`/`Unlock room` toggle button, a `Kick <name>` button per player (words, not icons; confirms inline before acting), a game picker built from `GAME_MANIFESTS` (radio group, each showing title, blurb, player range), a `Start game` button disabled with visible reason text until a game is selected and the participant count (humans + bot fill from 0015) is within range. Sends `kick`, `lock`, `select_game`, `start_game`.
- States: connecting, reconnecting banner (`aria-live="polite"`), rejected (`NOT_FOUND`: "This room has ended. Start a new one." with link to `/`), error. Empty list: "Waiting for players. Scan the code or go to <url> and enter <CODE>."
- Read from across a room: large type, high contrast, nothing essential in small text. Design reference: there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel.

## Non-goals
- No game views (0025), no results (0027), no QR logic (0022), no settings beyond lock.

## Acceptance criteria
- [ ] Given a fake connection with 3 players, the screen shows the code, URL, QR, three names with connection text, and counts; adding a player updates it without reload. Proof: `pnpm --filter @office-arcade/web test -- host-page` test `shows room and players`.
- [ ] Clicking `Kick <name>` then the inline confirm sends `kick {playerId}` once; `Lock room` sends `lock {locked: true}` and the button text flips from the room state, not local state. Proof: tests `kick flow`, `lock toggle`.
- [ ] Selecting a game sends `select_game`; `Start game` is disabled with a visible reason when none is selected or the count is out of range, and sends `start_game` when enabled. Proof: tests `game picker`, `start gating`.
- [ ] No tokens or connection ids are rendered or put in the DOM. Proof: test `no secrets in dom`.
- [ ] `NOT_FOUND` rejection shows the recovery message and a link to `/`; reconnecting shows the banner. Proof: tests `room ended`, `reconnecting banner`.
- [ ] (UI) Matches `docs/DESIGN.md` host-screen rules (there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel); checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report. Include a screenshot at 1440 px with 0, 3 and 12 players.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Break into small components under `features/host/components/` (`player-list`, `game-picker`, `room-code`). Logic that decides gating belongs in a computed signal in the page, not the template.

## Verification commands
- `pnpm --filter @office-arcade/web test -- host`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
