---
id: 0031
title: Deploy to Cloudflare (owner-approved only)
role: platform-engineer
status: blocked
owner:
size: M
depends_on: [0018, 0029, 0030]
touches:
  - packages/server/wrangler.jsonc
  - packages/server/package.json
  - packages/web/**
  - package.json
  - README.md
  - docs/DECISIONS.md
must_not_touch:
  - packages/shared/**
  - packages/server/src/room/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ROADMAP.md
  - docs/ARCHITECTURE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/durable-objects.md
  - docs/DECISIONS.md
---

## Goal
The worker and the web app are deployed to the owner's Cloudflare account and three real browsers play the placeholder game through the deployed URL, with per-room cost limits in force.

## Blocking question for the owner
Do you approve deploying to your Cloudflare account now? If yes: which account/login method, worker name, and hosting choice for the web build (Worker static assets or Pages). Owner (2026-12-20): deploy is deferred; nothing is deployed until the owner has tested locally and says so.

## Decided
The placeholder game is hidden from the public lobby on deploy (owner, 2026-12-20). Implement this as a manifest flag or env-driven filter in the lobby game list, add a test, and keep it visible in local dev and e2e.

## Context
- **Blocked until the owner approves.** Agents never deploy unprompted (`CLAUDE.md`, `packages/server/CLAUDE.md`). Set `status: todo` only after the owner writes an approval line here naming the account and what may be created (worker name, domain or `workers.dev`, Pages vs worker static assets).
- Step 1, before anything else: re-verify current Durable Objects pricing, limits and hibernation/alarm behaviour from the Cloudflare docs (list the exact pages and the date) and compare them with the notes left by 0018. Write the findings in a new decision entry (D16) with links; if cost or limits contradict the cost-guard defaults, stop and ask.
- Step 2: confirm the owner's account/login method (`wrangler login` or an API token the owner provides through their own shell; never write tokens into the repo or this ticket). Decide hosting for the Angular build: Worker static assets vs Pages, per current docs; record the choice and why.
- Step 3: deploy, set `vars` for cost guards, smoke test with `scripts/` against the deployed URL, then run the e2e from 0029 against it with `E2E_BASE_URL`.
- Decide and record the public-launch gates that are NOT done by deploying: privacy/consent, terms, licence, content tone (see `docs/SECURITY-AND-MODERATION.md` and `docs/DECISIONS.md` Open). Deploying the placeholder game must not make it appear as a real game to the public: it is hidden per the Decided section above.

## Non-goals
- No custom domain unless the owner names one. No ads, analytics, accounts. No production data.

## Acceptance criteria
- [ ] Owner approval line is present in Context before any deploy command is run. Proof: ticket text.
- [ ] D16 in `docs/DECISIONS.md` lists the re-verified pricing/limits with doc links and dates, and any change it implies. Proof: `grep -n 'D16' docs/DECISIONS.md`.
- [ ] `wrangler deploy` succeeds; the deployed URL serves the web app and `POST /api/rooms` works; the cost-guard `vars` are set. Proof: command output (redact account ids) and curl output.
- [ ] The 0029 scenario passes against the deployed URL (3 contexts, reconnect, axe). Proof: pasted test output.
- [ ] No secrets in the repo: `git diff` and `git grep -n 'CLOUDFLARE_API_TOKEN\|api_token'` show none. Proof: output.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Phase 0 is done when three real browsers play the placeholder game through the deployed URL and all checks are green (`docs/ROADMAP.md`).

## Verification commands
- `wrangler deployments list (after deploy)`
- `pnpm test:e2e with E2E_BASE_URL set`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
