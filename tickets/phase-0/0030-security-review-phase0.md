---
id: 0030
title: Security review of the Phase 0 platform
role: security-reviewer
status: todo
owner:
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
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
