---
id: 0009
title: Name and text filter
role: platform-engineer
status: review
owner: claude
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
- What changed: `packages/server/src/lib/text-filter-words.ts` (data only), `text-filter.ts` (`createTextFilter({familyFriendly = true, extraBlocked})` returning `checkName`, `checkText(raw, {maxLength?})`, `isBlockedWord`; results `{ok:true,text}` or `{ok:false, reason: EMPTY|TOO_LONG|BLOCKED|RESERVED}`), `text-filter.test.ts` (11 tests: names, evasion, no scunthorpe problem, family friendly setting, filters are independent, and more).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` green (server 33 tests). No `node:` imports in the files. Tests use only invented harmless words (`zork`, `plugh`, `meh`, `xyzzy`) through `extraBlocked`; the only real list entries touched are by a test that checks each list entry blocks itself without quoting them.
- Word list (the owner MUST review before public launch; the list is one small data file, easy to edit): 45 entries in three groups: strong root matches (3: explicit profanity that does not occur inside ordinary words), strong whole-word entries (26: further profanity, sexual-violence and porn terms, slurs and hate terms; blocked even when family-friendly is off), mild whole-word entries (16: mild profanity and anatomy words, blocked only while family-friendly is on). Reserved names: 9 (host, admin, administrator, moderator, mod, system, server, staff, office arcade).
- Decisions and deviations: matching works on tokens. Each whitespace-separated word is folded (lowercase, accents stripped, look-alikes `0 1 3 4 5 @ $` mapped, everything but a-z dropped, so `f.u.c.k` collapses), and runs of single characters are joined (`z o r k`). A repeated-letter-reduced form (`baaad` -> `bad`) is only used for entries of 4+ letters, because reducing `ass` gives `as`, a real word. Short or ambiguous words are whole-word only (this is how `Scunthorpe`, `Cockburn`, `Assassin`, `Shiitake`, `Fagan` pass). Known limits: `Niger` the country name and the exact words `rape`, `dyke`, `hitler`, `nazi` are blocked as names; letters from non-Latin scripts are not checked at all (they fold to nothing), and a determined player can still evade with creative spelling; the filter is a first line, with the host kick as the backstop. `checkText` caps at the shared `TEXT_MAX_LENGTH` even if a larger `maxLength` is passed. Reserved check also blocks a name that merely contains a reserved word as a separate word (`Admin Dave`).
- Follow-up tickets proposed: owner review of the word list before launch (already an open question); optional later ticket for non-Latin script handling.
