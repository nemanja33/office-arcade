---
id: 0028
title: One-command local dev and dev proxy
role: platform-engineer
status: review
owner: claude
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
- What changed: root `package.json` scripts (`dev`, `dev:web`, `dev:worker`, `dev:node`, `dev:node:web`, `dev:node:server`; the failing `dev` stub is gone), `packages/web/proxy.conf.json` (worker, port 8787), `packages/web/proxy.node.conf.json` (Node server, 8788), `packages/web/angular.json` (`serve.options.proxyConfig`, plus a `node` serve configuration), `README.md` (new 'Local development' section; the status line now says Phase 0 is in progress).
- Commands run and results (all from the repo root, Node 24.24.0):
  - `pnpm dev`: both started (`dev:worker: Ready on http://localhost:8787`, `dev:web: Local: http://localhost:4200/`). `curl -s -X POST http://localhost:4200/api/rooms` returned `{"code":"YKFX","hostToken":"<redacted>"}`. A Node 24 built-in `WebSocket` to `ws://localhost:4200/ws/YKFX` sent a host `join` and received `welcome` then `state` (room in `lobby`, `hostConnected: true`). So the web dev origin reaches the worker for HTTP and WebSocket.
  - Ctrl-C: SIGINT to the dev process group; afterwards 0 processes remained in the group, no `ng serve`, `wrangler` or `workerd` processes were left, and ports 4200 and 8787 were free (checked three times).
  - `pnpm dev:node` (0016 is done, so it works fully): `dev:node:server: Office Arcade node server: http://127.0.0.1:8788` and `dev:node:web: Local: http://localhost:4200/`; the same POST through 4200 returned a code, the same WebSocket got `welcome` and `state`; Ctrl-C left no processes and freed 4200 and 8788.
  - README commands run: `pnpm dev`, `pnpm dev:node`, the `curl` line, and `pnpm --filter @office-arcade/server exec tsx scripts/smoke-ws.ts http://127.0.0.1:8787` against a running worker (`smoke ok`); root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0. `pnpm install` was already done. `test:e2e` I did not re-run (the ticket does not ask; it is the 0003 smoke test).
- Decisions and deviations:
  1. The two processes are started by workspace-root scripts run through `pnpm -r --parallel --include-workspace-root run "/^dev:(web|worker)$/"`: pnpm's regex script selector, no new dependency. A plain `pnpm --filter ... run` cannot pass different arguments to each package, which `dev:node` needs (web must use the `node` proxy configuration), so the per-process commands live in the root as `dev:web`, `dev:worker`, `dev:node:web`, `dev:node:server`.
  2. Ports come from tool defaults I read in the output: wrangler 8787, Angular 4200, Node adapter 8788 (the 0016 default; no clash). They are not configurable by environment variable; the README says to edit the proxy `target`. No environment variables are needed.
  3. `wrangler dev` here keeps its Durable Object state in `.wrangler/state` (default); the Node server keeps rooms in memory only.
  4. Note on `pnpm dev` before 0018 ships to production: local `dev` uses the real storage-backed Room object.
  5. Windows is untested (the scripts avoid shell-specific syntax, but I only ran Linux).
- Follow-up tickets proposed: none.
