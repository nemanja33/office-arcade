# Cursor Royale

Flagship. Everyone is a named cursor on one shared screen; the game is a playlist of short rounds. Mock: `mocks/5-cursor-royale.html` (base "pop the pink, dodge the red"). Round modes: `herd-the-intern.md`, `tug-of-war.md`, `floor-is-lava.md`. Players: 2–16.

## Why this exists
We found no structured, scored, room-code shared-cursor party game with a host screen (see `docs/RESEARCH.md`): the niche is sandboxes and demos. This is the under-served format the owner liked most.

## Shared plumbing (build once, used by all rounds)
- Phone-as-cursor: touch/drag on the phone maps to a cursor on the host screen. Desktop players may use the mouse directly.
- Clients send cursor position at ~20 Hz (normalized 0–1 coordinates, so aspect ratios don't matter); server rate-limits and clamps.
- Server tick 20–30 Hz owns round physics; broadcasts positions and entities; clients interpolate.
- Scoreboard persists across rounds in the playlist; the room's overall winner is the highest total.
- Spectators/late joiners join as cursors in the next round.

## Base round: Pop the pink
Targets spawn at random; first valid click scores +1, red "bomb" targets cost −3. Server decides who clicked first (latency is part of the game; tick-ordered).

## Playlist
Host picks rounds or "random 5". Each round is a `GamePlugin` sub-mode sharing the cursor layer. Round length 30–60 s.

## Hidden state
None. Everything is public. Anti-cheat is about intent validation: max cursor speed, click rate cap.

## Bots
Cursors that drift, chase targets with human-like delay and misses.

## Moderation
Only names (filtered). No free text.

## Done when
A 4-player room plays a 5-round playlist with consistent scoring on phones and desktop, 20 Hz stream, smooth interpolation, and bots filling seats.
