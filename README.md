# Office Arcade

A browser party-game platform. Everyone joins a room by code on their phone; a shared screen (TV or laptop) shows the action. One site, one room code, many games. Built for office breaks first, designed to be public and free-to-play.

**Status:** Phase 0 (platform skeleton) in progress. The server platform and the Angular shell scaffold exist; the game UI is not built yet.

## Local development
Needs Node 24.15 or newer (the repo pins `.nvmrc`; run `nvm use`) and pnpm (`corepack enable`).

```bash
pnpm install
pnpm dev          # Angular dev server (4200) + local Cloudflare worker (wrangler dev, 8787)
pnpm dev:node     # Angular dev server (4200) + plain Node server (8788), no Cloudflare tooling
pnpm typecheck && pnpm lint && pnpm test
```

Open `http://localhost:4200`. The dev server proxies `/api` and `/ws` to the backend (`packages/web/proxy.conf.json` for the worker, `proxy.node.conf.json` for the Node server), so the browser only ever talks to port 4200. To use other ports, edit the `target` in those files (and run wrangler with `--port`, or the Node server with `PORT=...`). Ctrl-C stops both processes.

Quick check that the backend is reachable through the proxy:

```bash
curl -s -X POST http://localhost:4200/api/rooms        # {"code":"ABCD","hostToken":"..."}
pnpm --filter @office-arcade/server exec tsx scripts/smoke-ws.ts http://127.0.0.1:8787   # host + 2 players join (needs pnpm dev running)
```

Browser tests (Playwright) arrive with the end-to-end ticket; until then `pnpm --filter @office-arcade/web test:e2e` runs the smoke test.

## Try the mocks
Open `mocks/index.html` in a browser. Each mock shows the shared screen next to the phone controller. They are throwaway HTML with simulated players; the real games will match them.

## The games (all mocked)
Reply All, Cursor Royale (with Herd the Intern, Team Tug-of-War, The Floor Is Lava), Who Pushed to Prod?, Meeting Bingo, Crowd Control, Whisper Sketch, Chair Derby, Blend In. Specs: `docs/games/`.

## Stack
TypeScript everywhere. Angular front end. Cloudflare Durable Objects back end (one room = one actor). pnpm monorepo. See `docs/DECISIONS.md` for why.

## Where things are
- `CLAUDE.md` start here if you are an AI agent
- `docs/ROADMAP.md` what gets built and in what order
- `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TESTING.md`, `docs/SECURITY-AND-MODERATION.md`
- `docs/TICKETS.md` and `docs/AGENT-ROLES.md` how agents pick up and finish work
- `tickets/` the work items
- `mocks/` visual and behavioural reference

## License
Not decided yet; until one is added, all rights are reserved by the author.
