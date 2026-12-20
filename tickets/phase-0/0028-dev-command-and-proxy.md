---
id: 0028
title: One-command local dev and dev proxy
role: platform-engineer
status: todo
owner:
size: S
depends_on: [0003, 0017]
touches:
  - package.json
  - README.md
  - packages/web/proxy.conf.json
  - packages/web/angular.json
must_not_touch:
  - packages/server/**
  - packages/shared/**
  - games/**
  - packages/web/src/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - packages/web/CLAUDE.md
  - README.md
  - docs/TESTING.md
---

## Goal
`pnpm dev` starts the Angular dev server and the local Cloudflare worker together with `/api` and `/ws` proxied, and `pnpm dev:node` does the same against the Node adapter, so a developer or agent opens one URL and plays.

## Context
- Root `dev` replaces the failing stub from 0001: `pnpm -r --parallel` over the web `start` script and the server `dev` script (no `concurrently` or other new dependency).
- Root `dev:node` runs web `start` plus the server `dev:node` script (works once 0016 lands; until then it must fail with the server script's clear message, not hang).
- Proxy: `packages/web/proxy.conf.json` forwards `/api` and `/ws` (with `ws: true`) to the local worker origin. Read the current `wrangler dev` default port from its output, not memory, and use environment-free defaults; document how to override. `angular.json` `serve.options.proxyConfig` points at it. The server's Node-adapter port (0016) must differ; if it clashes, change the proxy via a second config (`proxy.node.conf.json`) used by `dev:node`.
- Add a short 'Local development' section to the root `README.md` (commands, ports, Node version, how to run e2e later).

## Non-goals
- No process manager, no Docker, no Cloudflare login, no deploy.

## Acceptance criteria
- [ ] `pnpm dev` starts both processes; `curl -X POST localhost:4200/api/rooms` (through the web dev server) returns `{code, hostToken}`; the process tree stops cleanly on Ctrl-C with no orphan `wrangler`/`ng` processes. Proof: command output and `ps` check in the handoff.
- [ ] A WebSocket opened through the web dev origin at `/ws/<code>` reaches the worker (use the Node 22+ built-in `WebSocket` in a one-line script). Proof: output pasted.
- [ ] `pnpm dev:node` is wired and its failure mode before 0016 is a clear message; after 0016 it works the same way as `dev`. Proof: output of both states (say which applies).
- [ ] README 'Local development' section exists and every command in it was run once. Proof: handoff lists them with results.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
`angular.json` is also edited by 0003 earlier; this ticket runs after it and only adds `proxyConfig`.

## Verification commands
- `pnpm dev (in one shell)`
- `curl -s -X POST http://localhost:4200/api/rooms`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
