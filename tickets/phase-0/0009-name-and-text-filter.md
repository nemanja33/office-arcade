---
id: 0009
title: Name and text filter
role: platform-engineer
status: todo
owner:
size: M
depends_on: [0005]
touches:
  - packages/server/src/lib/text-filter.ts
  - packages/server/src/lib/text-filter-words.ts
  - packages/server/src/lib/text-filter.test.ts
must_not_touch:
  - packages/shared/**
  - packages/server/src/room/**
  - packages/server/src/adapters/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/server-security.md
  - .claude/rules/protocol-and-validation.md
  - docs/DESIGN.md
---

## Goal
One conservative, dependency-free filter for player names and free text, family-friendly by default, that rooms, games (through `ctx.moderate`) and the room-code generator share.

## Context
- No new dependency. Built-in list lives in `text-filter-words.ts` as data only, kept small and conservative (clear slurs and explicit sexual or abusive terms, plus reserved impersonation names such as `host`, `admin`, `moderator`, `system`, `server`, `office arcade`). Do not copy a large third-party list. Content tone is an open owner question (`docs/DECISIONS.md` Open), so keep the list easy to edit and say so in the handoff; the owner reviews the list before public launch.
- `normalizeText` already exists in `@office-arcade/shared` (0005); use it, do not reimplement.
- API: `createTextFilter({familyFriendly = true, extraBlocked = []})` returns `{ checkName(raw), checkText(raw, {maxLength?}), isBlockedWord(word) }`; results are `{ok: true, text}` or `{ok: false, reason: 'EMPTY'|'TOO_LONG'|'BLOCKED'|'RESERVED'}`. `reason` is for logs and tests only; the wire error is `INVALID` with no explanation of which word matched.
- Matching: case-fold, strip accents, map common look-alikes (`0->o 1->i 3->e 4->a 5->s @->a $->s`), remove separators and repeated characters for the comparison only (the stored text stays as the player typed it). Avoid the Scunthorpe problem: long unambiguous roots may match inside words; short or ambiguous terms must match whole words only.
- `familyFriendly: false` relaxes mild-profanity entries only; slurs and reserved names stay blocked.

## Non-goals
- No wiring into rooms (0010) or games. No report flow. No logging of the offending text (see `.claude/rules/errors-and-logging.md`: never log user text unescaped).

## Acceptance criteria
- [ ] Names: `''`, whitespace-only, over `NAME_MAX_LENGTH`, and each reserved name (any casing, with look-alike letters like `H0st` or `adm1n`) are rejected; `Dana`, `Zoë`, `Ng` pass. Proof: `pnpm --filter @office-arcade/server test -- text-filter` test `names`.
- [ ] Blocked-word evasion: spaced (`b a d`), repeated (`baaad`), look-alike and mixed-case variants of a list entry are all rejected (use a harmless test word injected through `extraBlocked`, not a real slur, in the committed tests). Proof: test `evasion`.
- [ ] False positives: `Scunthorpe`, `Assassin`, `Cockburn`, `Dickinson`, `Classic` style names pass. Proof: test `no scunthorpe problem` (agent picks representative cases; at least five).
- [ ] `checkText` enforces the supplied `maxLength` and returns the normalized text; `familyFriendly:false` allows a mild entry that `true` blocks, and both block a slur-tier entry (tier tested via `extraBlocked` tiers or a documented test hook). Proof: test `family friendly setting`.
- [ ] Pure and platform-free: no `node:` imports, no module-level mutable state; creating two filters does not share state. Proof: lint plus test `filters are independent`.
- [ ] Handoff lists the word categories and count (not the words) and states the owner must review them. Proof: handoff text.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Precompute the comparison forms once in `createTextFilter`, not per call. Keep the list file free of anything you would not want quoted in logs; tests must not contain real slurs.

## Verification commands
- `pnpm --filter @office-arcade/server test -- text-filter`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
