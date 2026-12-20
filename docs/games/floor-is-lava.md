# Cursor Royale round: The Floor Is Lava

Mock: `mocks/11-floor-is-lava.html`. Part of `cursor-royale.md`. Players: 2–16, last one standing.

## Rules
- Arena is a grid (mock: 9×6). Every few seconds a wave marks random tiles yellow (warning, ~1.3 s) then red (lava, ~2 s), then they reset.
- A cursor on a lava tile is eliminated (ghosted; can spectate). Waves grow with each round (more tiles).
- Last cursor alive wins; if the last two die in the same tick, they tie. Auto-restart after a short results screen.

## Server
Server owns the tile state machine and the elimination check (tile under each cursor each tick). Clients only render. Wave generation is seeded per round so replays/tests are deterministic.

## Fairness
Warning time must exceed typical latency + reaction (keep ≥ 1.2 s). Always leave enough safe tiles for the surviving players to fit.

## Bots
Dodge to the nearest safe tile with a reaction delay; one slower bot so there's always something to catch.

## Hidden state / moderation
None.

## Done when
Elimination is decided only by the server, deterministic tests cover wave generation and tie handling, and the mock's feel (warn → lava timing) is matched.
