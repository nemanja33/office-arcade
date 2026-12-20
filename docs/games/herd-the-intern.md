# Cursor Royale round: Herd the Intern

Mock: `mocks/9-herd-the-intern.html`. Part of `cursor-royale.md`; uses its cursor layer. Players: 2–16, cooperative (team vs clock) or two teams racing.

## Rules
- One "intern" entity flees from any cursor within ~150 px (normalized: ~0.15 of the arena width), with friction and wall bounce.
- Goal: push it into "Meeting room 2" (a pen on the right). Each successful pen = +1 for the room (or for the team that last scared it, in team mode). The intern respawns after ~1 s.
- Round: 45 s. Score = intern count; individual credit goes to cursors that scared it in the last second before the pen.

## Server
Server owns intern physics (tick 20–30 Hz); clients render interpolated positions. Flee force, friction and bounce constants live in one config object so they can be tuned.

## Bots
Cursors that position themselves on the opposite side of the intern from the pen and nudge, with noise.

## Hidden state / moderation
None.

## Tuning notes (from mock)
Flee strength 0.9, friction 0.93, bounce 0.6 felt right on a 1000×560 arena; re-tune with real network latency.

## Done when
Feels fair at 100–200 ms latency, scoring attribution is tested, round ends cleanly into the playlist.
