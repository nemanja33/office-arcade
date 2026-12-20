---
id: 0004
title: CI workflow
role: platform-engineer
status: review
owner: claude
size: S
depends_on: [0002, 0003]
touches:
  - .github/workflows/ci.yml
must_not_touch:
  - packages/**
  - games/**
  - package.json
  - docs/**
read_first:
  - CLAUDE.md
  - docs/TICKETS.md
  - docs/TESTING.md
  - docs/DECISIONS.md
---

## Goal
Every push to `master` runs install, typecheck, lint and tests in GitHub Actions and reports red or green, so agents pushing directly to `master` get fast independent feedback.

## Context
- Agents push straight to `master` (see `docs/TICKETS.md`); CI runs after the push, it does not gate it. Branch protection is an owner decision (`docs/DECISIONS.md` Open).
- Use only first-party `actions/*` and `pnpm/action-setup`; pin versions by major tag or SHA. No third-party marketplace actions without asking.
- Read Node version from `.nvmrc` (`node-version-file`).

## Non-goals
- No deploy step, no Playwright job (0029 may add one), no caching tricks beyond the setup actions' built-in cache.

## Acceptance criteria
- [ ] When a commit is pushed to `master`, the workflow runs `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, in that order. Proof: the workflow file shows those steps; the first run on GitHub is green (link in the handoff; if no push access to Actions, say so and verify with `actionlint` or manual review).
- [ ] Workflow also triggers on `pull_request` and has least-privilege `permissions: contents: read`. Proof: file content.
- [ ] Workflow has no secrets references and does not deploy. Proof: `grep -n 'secrets\|wrangler deploy' .github/workflows/ci.yml` empty.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep it to one job. Concurrency group cancels superseded runs on the same ref.

## Verification commands
- `pnpm typecheck && pnpm lint && pnpm test`
- `gh run list --workflow ci.yml --limit 1 (if gh is authenticated)`

## Handoff report
- What changed: `.github/workflows/ci.yml`, one job `check` on `ubuntu-latest` (15 min timeout): checkout, pnpm setup, Node from `.nvmrc` with pnpm cache, then `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`. Triggers: push to `master` and `pull_request`. `permissions: contents: read`. Concurrency group `ci-${{ github.ref }}` cancels superseded runs.
- Commands run and results: `grep -n 'secrets\|wrangler deploy' .github/workflows/ci.yml` is empty. Prettier check passes on the file. Root `pnpm typecheck && pnpm lint && pnpm test` green.
- Decisions and deviations: Action majors pinned by tag as the newest found with `git ls-remote`: `actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6` (first-party plus `pnpm/action-setup` only). `pnpm/action-setup` reads the version from `packageManager` (pnpm@12.30.1). Not verified on GitHub: the `gh` on this machine is a different program (not the GitHub CLI), `actionlint` is not installed, so I could not read the first run's result or lint the file. The owner should check the Actions tab after this push (Actions must be enabled on `nemanja33/office-arcade`); the `pnpm approve-builds` settings in `pnpm-workspace.yaml` should let CI install, but that is untested. Playwright is not part of CI (0029 may add it).
- Follow-up tickets proposed: none.
