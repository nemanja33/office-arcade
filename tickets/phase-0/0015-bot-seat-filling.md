---
id: 0015
title: Bot seat filling and bot driving
role: platform-engineer
status: review
owner: claude
size: S
depends_on: [0014]
touches:
  - packages/server/src/room/bots.ts
  - packages/server/src/room/bots.test.ts
  - packages/server/src/room/game-runner.ts
must_not_touch:
  - packages/shared/**
  - packages/server/src/adapters/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/games/reply-all.md
  - .claude/rules/games.md
  - .claude/rules/testing-server.md
---

## Goal
Games work with two humans: at start the room adds bot players up to the manifest minimum, and bots act through the plugin's `bots` policy whenever it is their turn.

## Context
- Bot players appear in `RoomView.players` with `isBot: true` and names from a small fixed list (`Bot Barry`, etc.; filtered like any name). They have no connection and no token.
- Fill rule: at `start_game`, bots = max(0, `manifest.players.min` - humans), never exceeding `manifest.players.max`. Humans keep priority. No host control to change this in Phase 0.
- Driving: after any step (start, intent, timer, player status), loop over bots calling `plugin.bots.decide(state, botId, ctx)`; apply each returned intent as that bot's actor; stop when no bot returns an intent or after a hard cap of `players.max * 4` iterations (guards infinite loops). Bots act immediately; humanlike delays are a later nicety.
- Plugins without `bots` and a human count below min -> `start_game` rejected `INVALID`.
- Bots are removed when the game returns to the lobby.

## Non-goals
- No delayed bot behaviour, no difficulty settings, no taking over seats of disconnected humans.

## Acceptance criteria
- [ ] When 2 humans start `placeholder` (min 2) no bots are added; with 1 human the start is rejected `INVALID` unless bots fill to min (then 1 bot is added). Proof: `pnpm --filter @office-arcade/server test -- bots` tests `fill to minimum`.
- [ ] Bots never exceed `players.max` and are removed on return to lobby. Proof: tests `bot cap` and `bots leave with the game`.
- [ ] A game with 1 human + bots progresses to `results` driven only by bots plus one human intent script. Proof: test `bots drive game`.
- [ ] Bot driving terminates when a faulty fake bot always returns an intent (iteration cap hit, logged once). Proof: test `bot loop is bounded`.
- [ ] Leak test: bots' presence adds no field to any viewer's view that reveals which players are bots beyond `RoomView.players[].isBot`, which is public by design; game views contain no bot marker. Proof: test `game views do not mark bots`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Reply All says bots fill empty seats; whether to disclose bots to players is a product choice recorded here as 'disclosed in the player list'. Flag it in the handoff for the owner.

## Verification commands
- `pnpm --filter @office-arcade/server test -- bots`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: new `room/bots.ts` (`BOT_NAMES` 12 fixed names, `botsNeeded`, `addBots`, `removeBots`, `humanCount`), `room/bots.test.ts` (10 tests), and `room/game-runner.ts` (start fills bots; `back_to_lobby` removes them; new exported `driveBots`, called after every operation from `applyPlayerStatusHooks`; the plugin-call helper became generic `callWithRng`).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (server 158 tests). Named tests present: `fill to minimum`, `bot cap`, `bots leave with the game`, `bots drive game`, `bot loop is bounded`, `game views do not mark bots`, plus contained failures from a throwing or invalid bot policy and plugins without bots.
- Decisions and deviations: (1) Product choice for the owner: bots are disclosed in the player list (`RoomView.players[].isBot` is true, names start with `Bot `); game views carry no bot marker. (2) A game needs at least one human; zero humans is `INVALID` even if bots could fill (the 0014 test for too few players was updated to that rule). (3) Fill rule: `max(0, min(minPlayers, maxPlayers) - humans)`; plugins without `bots` need `humans >= min`. (4) Security fix outside `touches`: `lobby.ts` token lookup now ignores bots and empty tokens. Bots have an empty token, and a join with an empty token (blocked by the wire schema, but not by the reducer) would have bound the connection as a bot; a test caught it. (5) Bots act immediately after each step, with the iteration cap `manifest.players.max * 4` (32 for the placeholder), logged once as `bots.loop_capped`. (6) A bot's decision advances the game's saved rng, so a hibernated room continues identically. (7) Bot scores are kept through `results` and dropped with the bots on return to the lobby.
- Follow-up tickets proposed: none.
