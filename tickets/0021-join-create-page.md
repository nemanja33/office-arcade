---
id: 0021
title: Join / create page
role: angular-engineer
status: todo
owner:
size: S
depends_on: [0019, 0020]
touches:
  - packages/web/src/app/features/join/**
must_not_touch:
  - packages/web/src/app/core/**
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
  - docs/games/reply-all.md
---

## Goal
A visitor lands on `/`, either types a 4-letter code to go to `/play/<CODE>` or starts a new room and lands on `/host/<CODE>` as its host.

## Context
- Replaces the stub `features/join/pages/join-page.ts` from 0003 (route already wired; do not edit `app.routes.ts`).
- Join: one code field (uppercases, strips spaces, max 4, validated with `RoomCodeSchema`; inline error that says what to fix), submit button text "Join room". Navigates to `/play/<CODE>`; whether the room exists is decided when the phone page connects, so no existence check here (`docs/SECURITY-AND-MODERATION.md`).
- Create: button "Host a game" calls `RoomApi.createRoom()`; while pending the button is disabled and says "Creating room..."; on success navigates to `/host/<CODE>`; on failure shows "We couldn't create a room. Try again." with a retry.
- Copy follows `docs/DESIGN.md`: sentence case, plain verbs, same action names across the flow. Phone-first layout; no icon-only controls.
- Design reference: there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel.

## Non-goals
- No name entry (phone shell, 0024), no recent-rooms list, no auth, no marketing content.

## Acceptance criteria
- [ ] Typing `ab c d` yields `ABCD` in the field; a short or invalid code shows an inline error linked with `aria-describedby` and blocks navigation; a valid code navigates to `/play/ABCD`. Proof: `pnpm --filter @office-arcade/web test -- join-page` (fake router/`FakeRoomConnection`).
- [ ] Clicking 'Host a game' calls `createRoom` once (double click does not call twice), shows the pending text, then navigates to `/host/<code>`; a failed call shows the error and allows retry. Proof: tests `create room flow`, `create failure`.
- [ ] Every control is a real labelled form control or button with words; the page has one `h1`; focus moves to the error summary on invalid submit. Proof: tests plus axe check in 0029; in this ticket run the in-browser accessibility snapshot and attach it.
- [ ] (UI) Matches `docs/DESIGN.md` (there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel); checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Use a typed reactive form or signal-based form with native validation attributes; no new form library.

## Verification commands
- `pnpm --filter @office-arcade/web test -- join-page`
- `pnpm --filter @office-arcade/web start (then check in a browser)`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
