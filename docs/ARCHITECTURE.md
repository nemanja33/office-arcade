# Architecture

## Shape
- Three client roles connect to one room by WebSocket: **host** (shared screen), **player** (phone), later **spectator/audience**.
- One **Room** = one Durable Object instance = one single-threaded actor holding all state for that session. Rooms never talk to each other, so scale = more rooms, placed by the platform.
- All rules run on the server. Clients render what they are sent and send intents (`vote`, `submit`, `move`).

## Layers (dependency direction: down only)
1. `games/<name>` — rules + views for one game. May import `shared`. Never imports another game.
2. `packages/server` — Room (lobby, players, phase/timer runner, bots, moderation hooks). Imports `shared` and game rule modules through the registry.
3. `packages/shared` — zod schemas, `GamePlugin` server interface, types. No runtime dependency on any platform or UI framework.
4. Adapters (in `packages/server`): `do-adapter` (Cloudflare Durable Object + hibernating WebSockets) and `node-adapter` (plain `ws`, local dev and fallback). Game and room logic must not import anything platform-specific.

## GamePlugin interface (v1, D14)
Source of truth: `packages/shared/src/plugin/types.ts`.
```ts
interface GamePlugin<S, I, V> {
  manifest: GameManifest
  intentSchema: z.ZodType<I>                                   // the room validates the opaque `game` intent first
  init(ctx: InitCtx): Step<S>
  onIntent(state: S, actor: Actor, intent: I, ctx: Ctx): Step<S>   // validate phase, actor, target; never trust
  onTimer(state: S, timerId: string, ctx: Ctx): Step<S>            // phase advance
  onTick?(state: S, dtMs: number, ctx: Ctx): Step<S>               // cursor/physics games only
  onPlayerStatus?(state: S, playerId: string, status: 'connected' | 'disconnected' | 'left', ctx: Ctx): Step<S>
  viewFor(state: S, viewer: Viewer): V                             // filtering happens here
  bots?: BotPolicy<S, I>                                           // decide(state, botId, ctx): I | null
}
type Step<S> = { state: S; effects: Effect[] }
type Effect =
  | { type: 'schedule'; timerId: string; atMs: number }
  | { type: 'cancel'; timerId: string }
  | { type: 'end'; scores: Record<string, number> }              // scores add to room totals; room goes to `results`
type Actor = { kind: 'host' } | { kind: 'player'; id: string }
type Viewer = Actor | { kind: 'audience' }
type Ctx = { now: number; rng: Rng; id(): string; players: { id; name; isBot }[]; moderate(text): { ok: true; text } | { ok: false } }
```
- Pure functions over state: easy to unit-test with no network. Side effects are returned as `effects`; the room turns them into alarms and score updates.
- `viewFor` is the only path from state to a client. Hidden info (roles, secret votes, unrevealed alibis) is removed here.
- State is plain JSON; `assertJsonRoundTrip` (in `packages/shared`) is the runtime check every game's tests call.
- Registries hold `AnyGamePlugin` (type parameters erased, no `any`) via `eraseGamePlugin`.

## GameManifest (shared by server and web)
The server registry and the web view registry must agree on what games exist. `packages/shared` exports one manifest per game, plain data with no UI imports:
```ts
interface GameManifest { id: string; title: string; blurb: string; players: {min:number; max:number}; tick: boolean; needsText: boolean; theme: GameTheme }
// GameTheme = { bg, surface, ink, accent, accent2, fontDisplay } as CSS strings; the web maps them to --game-*
```
`GAME_MANIFESTS` (a readonly array in `packages/shared/src/manifests/`), `GameId` (derived union) and `getManifest(id)` are the single list of games. A new game adds one line there.
The lobby lists games from manifests; the server instantiates the plugin by `id`; the web app lazy-loads views by `id`. Adding a game = a manifest, a server plugin and web components registered in the two registries.

## Protocol (finalise in the shared-interfaces ticket)
- Every message is JSON with an envelope `{ v: number, t: string, ... }`: `v` is the protocol version (reject unknown majors), `t` the message type. Client messages are intents; server messages are `welcome`, `state` (the viewer's filtered view), `error`, `kicked`.
- Server sends full filtered snapshots for phase games and snapshots plus compact deltas for tick games; clients tolerate dropped or reordered packets (sequence numbers on tick state).
- Cursor and input messages are state, not events, and are rate-limited server-side.
- Errors are typed codes (`PHASE`, `FORBIDDEN`, `FULL`, `RATE_LIMITED`, `INVALID`), never free text from the server.
- Schemas live in `packages/shared` as zod; types are inferred from them.

## Room lifecycle
`lobby → (game: phases…) → results → lobby`. Host picks the next game from the lobby. Scores persist across games within a room.
- Join: 4-letter code (no ambiguous letters), name entry, private reconnect token stored in `localStorage`.
- Reconnect: seat held ~60 s; host may kick or replace.
- Timers and phases are server-owned. Clients only render the phase they receive.
- Bots fill empty seats through the plugin's `bots` policy so games work with 2 players.

## Persistence and hibernation (design constraint)
A Durable Object that is idle is evicted from memory and its class fields are reset; connected sockets survive and the constructor runs again on wake. Therefore: game and room state is plain JSON, persisted to storage after each change and rehydrated on wake; per-connection data lives in the socket attachment; phase timers are alarms, not `setTimeout`. This is why `GamePlugin` state must round-trip through `JSON.stringify` (enforced by a serialization test). Back-end specifics and gotchas: `packages/server/CLAUDE.md`.

## Ticking games
Cursor Royale rounds, Chair Derby, Crowd Control, Blend In need a fixed-rate loop (target 20–30 Hz server tick, clients interpolate). Phase games (Reply All, Who Pushed, Bingo, Sketch) use timers only. Rooms without a ticking game hibernate between messages. A ticking room stays awake (it cannot hibernate while a tick is active) and is billed for wall-clock duration, so tick rate, players and duration are capped and ticking stops when a round ends. Still to verify against current Cloudflare docs in the deploy ticket: the best way to drive a tick (alarms vs interval) and the exact cost. Keep tick rate and room duration configurable so cost can be capped.

## Web (Angular)
- Single Angular app (standalone components, signals, lazy routes). Routes: `/` (join/create), `/host/:code`, `/play/:code`.
- A **game view registry** maps `gameId` to lazy `loadComponent(() => import('games/<name>/web/host'))` (and `phone`). A game's code downloads only when it starts.
- A `RoomConnection` service owns the WebSocket, reconnect token and the latest filtered view as a signal; game components read the view signal and call `send(intent)`. They never open sockets themselves.
- Realtime views (cursors, race, blob, floor) render to canvas with `requestAnimationFrame` and interpolate; menus, lists and results use templates. Angular specifics (22 defaults, zoneless, signals): `packages/web/CLAUDE.md`.
- Game web code lives in `games/<name>/web/` and is compiled by the Angular workspace via path mapping; game rules in `games/<name>/server/` stay Angular-free so they run in the Durable Object and the Node adapter.
- No microfrontends (see DECISIONS).

## Not decided yet
Accounts/persistence, ad placement, leaderboards, daily challenge, content packs storage. Out of scope until Phase 0 + first game ship.
