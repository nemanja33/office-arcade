# Decisions (settled — do not re-litigate without a new ticket and a new entry)

Format: decision, reason, rejected alternatives. Dates are 2026-12-20 unless noted.

## D1 One site, one room code, many games
Host picks the next game from the lobby; scores persist per room. Reason: simplest to host, share and grow. Rejected: separate site per game.

## D2 TypeScript everywhere
Shared message types between client and server, one language. Rejected: Go (strong for rooms-as-goroutines, but needs generated shared types and its own room routing), Python/FastAPI (lower per-process throughput, same routing cost).

## D3 Cloudflare Durable Objects, room = actor
Public free-to-play with many concurrent sessions per game: a room is naturally one actor, placement and routing come from the platform, no sticky sessions or room registry to run. The owner has a Cloudflare account.
- Risks to verify before deploying: current pricing/limits, cost of always-awake ticking rooms, local-dev ergonomics.
- Mitigation: game logic is plain TS; DO adapter is thin; a Node adapter exists for local dev and as an escape hatch.
Rejected: single Node process (does not scale), Node cluster + Redis room registry (more ops), Colyseus (framework lock-in; second choice if building room plumbing proves costly), Supabase/Firebase realtime (trusted clients cannot keep hidden roles or secret votes secret; no server game loop).

## D4 Plugin monorepo, not microfrontends
One team, one deploy, one shared session. Microfrontends add module-federation tooling and version skew for no benefit. Modularity comes from one folder per game with lazy-loaded Angular views (`loadComponent`). Rejected: microfrontends.

## D5 Server is the referee
Clients send intents; the server validates and owns state; each viewer gets a filtered view. Required for hidden-role games and anti-cheat.

## D6 Build incrementally, one game at a time
Phase 0 platform first, then games. Order: Reply All, Cursor Royale (+ rounds), Who Pushed to Prod?, then the rest. The owner explicitly named Who Pushed to Prod? and Cursor Royale as flagships and wants all eleven eventually.

## D7 Public free-to-play from the start of design
Abuse controls (rate limits, text/name filtering, kick/report) are in scope early. Costs are not expected to be high at launch. Ads maybe later; not scoped.

## D8 Product direction: office-native, not generic clones
Known formats (Quiplash, Gartic Phone, Spyfall) are fine as bases, but the identity is office settings and in-jokes, and under-served formats (shared-cursor rounds, social stealth, collective control). See `docs/RESEARCH.md`.

## D9 Frontend: Angular
Owner's choice (2026-12-20). Standalone components, signals, lazy routes, OnPush. Consequences: no React/Vite/Next assumptions anywhere; the global template's React rules don't apply; game views are Angular components in `games/<name>/web/`; shared/server code stays framework-free so the backend is unaffected; realtime canvas views run outside change detection. Rejected: Vite + React (previous draft, never built).

## D10 One shared back end; games are plugins
There is one deployed server: one Room Durable Object class and one worker. A game contributes only its rules (`games/<name>/server`) as a `GamePlugin` that the room instantiates by `gameId` at runtime. Lobby, players, reconnect, timers, bots, moderation and rate limiting are shared platform code. Reason: one room code spans several games, shared concerns are written once, and one deploy. Rejected for now: a Durable Object class or worker per game (more deploys and duplicated platform code; revisit only if a game's load needs isolating).

## D11 Developer guidance split by package
`packages/web/CLAUDE.md` (Angular, adapted from the owner's portfolio setup, Angular 22 defaults) and `packages/server/CLAUDE.md` (Node/Durable Objects) hold stack-specific rules; path-scoped files in `.claude/rules/` hold the detail. Root `CLAUDE.md` stays short.

## D12 Project name: Office Arcade
Repo `office-arcade`, package scope `@office-arcade/*` (2026-12-20). Easy to rename later; the name is not user-facing until launch branding.

## D13 Wire protocol v1
Interface change (ticket 0005, 2026-12-20). The only wire shapes live in `packages/shared/src/protocol/` as zod schemas; types are inferred.
- **Envelope:** every frame is JSON `{ v: 1, t, ... }`. `PROTOCOL_VERSION = 1`; any other `v` is rejected as `INVALID` (no separate version error). Inbound check order: size (UTF-8 bytes, `MAX_FRAME_BYTES = 4096`) -> JSON -> envelope -> schema; parsing never throws.
- **Client messages:** `join {role, name?, token?}`, `kick {playerId}`, `lock {locked}`, `select_game {gameId}`, `start_game`, `end_game`, `back_to_lobby`, `game {intent}` (opaque, validated by the game plugin). Client schemas are strict: unknown keys are `INVALID`. Reports and abuse flow are out of scope for Phase 0.
- **Server messages:** `welcome {code, playerId|null, role, token?, serverNow}` (token only in the reply to the joiner), `state {seq, room, game: {id, view}|null}`, `error {code, in?}`, `kicked`. `RoomView = {code, phase: lobby|playing|results, locked, hostConnected, selectedGameId, maxPlayers, players[{id, name, connected, isBot, score}]}`; the host is not a player. Tokens and connection ids never appear in any view; schemas strip unknown keys on parse so a leaked field cannot pass through the web validator.
- **Error codes (exactly six):** `INVALID`, `PHASE`, `FORBIDDEN`, `FULL`, `RATE_LIMITED`, `NOT_FOUND`. Lobby mapping: locked room -> `FORBIDDEN`; name rejected or taken -> `INVALID`; room at capacity -> `FULL`; unknown room code -> `NOT_FOUND`; message wrong for the current phase -> `PHASE`. Error frames carry the code and the offending message type, never free text.
- **HTTP:** `POST /api/rooms` -> `{code, hostToken}`; WebSocket at `/ws/:code`. Keepalive is the plain text frames `ping` / `pong` (not JSON) so a Durable Object can auto-respond without waking.
- **Limits:** name 1-16 characters, free text up to 200, counted in code points after normalization. `normalizeText` applies NFC, turns whitespace into single spaces, strips control and zero-width characters, trims. Room codes: 4 letters from A-Z without `I` and `O`, uppercased on parse.
- **Why:** one source of truth so server, web and tests cannot drift; cheap checks first so a bad frame costs only the sender; opaque game intents keep the platform schema stable while games evolve.

## Open
- Content tone / how edgy prompts may be.
- Ticket tool beyond repo markdown (GitHub Issues / Linear later?).
- Repository licence.
- Whether agents push straight to `master` stays acceptable once CI exists (revisit with branch protection).
