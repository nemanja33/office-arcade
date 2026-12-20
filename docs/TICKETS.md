# Tickets (written for agents)

Tickets are the unit of work for a swarm of coding agents. They are not written for humans to skim. A ticket must give one agent, starting cold in a fresh session, everything it needs to finish and prove the work, and nothing it has to guess. One file per ticket in `tickets/`.

## Principles (from research, see Sources)
1. **One ticket = one slice = one session.** Small enough to finish in a single focused context. Epics are split; a vague "build the lobby" ticket makes the agent guess ordering.
2. **Brief, not essay.** Every ticket states: goal, who you are (role), what to read, what you may touch, what you must not touch, how success is checked, and what to hand back. Vague briefs make agents misread the task or duplicate each other's work.
3. **Testable acceptance criteria.** Each criterion has a trigger, an observable result, and ideally the exact command that proves it. "Works well" is not a criterion. Prefer writing the failing test first.
4. **Durable rules live in repo files, not in tickets.** Stack, commands, conventions and forbidden patterns are in `CLAUDE.md`, `.claude/rules/` and `docs/`. A ticket links to them; it does not copy them (that wastes context and drifts).
5. **Boundaries are explicit.** `touches` (allowed paths) and `must_not_touch` stop parallel agents colliding. New dependencies need approval.
6. **Verify with evidence, not the agent's say-so.** Done means commands were run and their output is in the report; the reviewer checks the diff and reruns the checks.
7. **Right role, right tools.** Each ticket names the agent role (`.claude/agents/<role>.md`). Reviewers are read-only.

## File name
`tickets/<phase>/<id>-<slug>.md` (Phase 0 lives in `tickets/phase-0/`), ids zero-padded: `0003-room-durable-object.md`. Start from `tickets/_TEMPLATE.md`.

## Template (also in `tickets/_TEMPLATE.md`)
```markdown
---
id: 0003
title: Room Durable Object
role: platform-engineer        # see .claude/agents/ and docs/AGENT-ROLES.md
status: todo                   # todo | in-progress | review | done | blocked
owner:                         # filled when claimed
size: M                        # S (<1h) | M (a few hours) | L (split it)
depends_on: [0001, 0002]
touches:                       # the only paths this ticket may edit
  - packages/server/src/room/**
must_not_touch:
  - packages/shared/**         # interface changes need their own ticket
read_first:                    # in this order
  - CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/games/reply-all.md
  - mocks/1-reply-all.html
---

## Goal
One or two sentences: the outcome and why it matters. State the user-visible or system-visible result, not the implementation.

## Context
Only what is not already in `read_first`: links to decisions (D-numbers), constraints, gotchas.

## Non-goals
What this ticket deliberately does not do (keeps scope tight).

## Acceptance criteria
- [ ] When <trigger>, then <observable result>. Proof: `pnpm test -- room.join` passes.
- [ ] <hidden-state criterion> Proof: test `viewFor never leaks roles` passes.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green.
- [ ] (UI) Checked in a browser at 375 / 768 / 1440 px; screenshots attached to the report.

## Implementation notes (optional)
Suggested approach, file names, pitfalls. Advice, not a script; the agent may deviate if it records why.

## Verification commands
Exact commands the reviewer reruns.

## Handoff report (the agent fills this in before `status: review`)
- What changed (files, one line each)
- Commands run and their results (paste the tail of the output)
- Decisions made and why; anything that deviates from the ticket
- Follow-up tickets proposed (do not do the work silently)
```

## Lifecycle and rules for agents
1. **Claim:** set `owner` and `status: in-progress` first. Do not start if any `depends_on` ticket is not `done`.
2. **Read** everything in `read_first` before writing code. Do not read or touch anything outside this repo folder.
3. **Stay in bounds:** edit only `touches`. If you need another path, stop and write a new ticket or escalate; do not edit it.
4. **Interface changes** (`packages/shared`, `GamePlugin`, message schemas) are their own tickets and need a `docs/DECISIONS.md` entry.
5. **Test first** where practical: turn acceptance criteria into failing tests, then make them pass.
6. **Escalate instead of guessing:** if the ticket is ambiguous, contradicts a doc, or needs a new dependency, set `status: blocked`, explain in the handoff, and stop.
7. **Finish:** criteria ticked with evidence and the handoff report filled, then set `status: review`.
8. **Commit and push to `master`** once the checks are green (see "Git and pushing" below). Review happens after the push; it does not block it.
9. **Review:** a different agent (`qa-engineer` or `security-reviewer`) reruns the checks and reads the diff. The author does not mark their own ticket `done`. Problems found become follow-up commits or new tickets.

## Git and pushing
- Work directly on `master`; there are no per-ticket branches. After a ticket's acceptance criteria pass, commit and push to `origin master`.
- Before pushing: `git pull --rebase origin master`, rerun `pnpm typecheck && pnpm lint && pnpm test`, then `git push origin master`. If the push is rejected, pull --rebase again and retry; never force-push.
- Never push with failing checks. If checks are red and you cannot fix them within the ticket's scope, do not push: set `status: blocked` and explain.
- Small atomic Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`), reference the ticket id (`feat(0003): room join by code`). The commit author is the repo owner, set in repo config; do not change git config.
- No AI attribution lines (no `Co-Authored-By`, no "Generated with"). Commits carry only the owner's name.
- Because agents share `master`, keep `touches` disjoint for work running in parallel; that is what prevents rebase conflicts.
- Never commit `.env*`, secrets, build output or anything outside this repo folder.

## Writing tickets (for the `ticket-author` role)
- Split until each ticket is size S or M. Never ship an L.
- Order by dependency: Phase 0 interface tickets first (they block everything), then platform, then games in the order in `docs/ROADMAP.md`.
- Give every ticket at least one criterion a command can check. For hidden-information games add a leak test criterion.
- For UI tickets, name the mock to match and require browser verification at the three widths.
- Keep `touches` disjoint across tickets that can run in parallel.
- Do not restate repo-wide rules; link them.

## Sources
- [Coding agent task specifications that work (Factory)](https://factory.com/articles/coding-agent-task-specifications): testable criteria, enough detail to rule out look-alike solutions.
- [Spec-driven development: acceptance criteria AI agents can build from (Endor Labs)](https://www.endorlabs.com/learn/spec-driven-development): one slice per spec, forbidden files, dependency approval.
- [How to write a spec an AI coding agent can build from (DEV)](https://dev.to/hyunki_lee_8468917e27b63e/how-to-write-a-spec-an-ai-coding-agent-can-build-from-4a0o): put test commands in the criteria first.
- [Context is a budget (Explyt)](https://explyt.ai/en/blog/context-is-a-budget-ai-coding-agents-team-process) and [foojay](https://foojay.io/today/context-is-a-budget-ai-coding-agents-team-process/): durable rules in repo files, one task per session, verify with executable checks.
- [How we built our multi-agent research system (Anthropic)](https://www.anthropic.com/engineering/multi-agent-research-system): a subagent brief needs objective, output shape, tools/sources and explicit scope limits, or agents duplicate work and misread tasks.
- [Claude Code subagents](https://code.claude.com/docs/en/sub-agents): role files with a short description and the detail in the system prompt; restrict tools to the role.
- [Writing an effective AGENTS.md (AAIF)](https://aaif.io/blog/writing-an-effective-agents-md): concrete, repo-specific instructions beat generic advice. Some of the quantitative claims in these sources are self-reported; treat them as guidance, not proof.
