# Cursor Royale round: Team Tug-of-War

Mock: `mocks/10-tug-of-war.html`. Part of `cursor-royale.md`. Players: 2–16, two teams (auto-balanced; host can shuffle).

## Rules
- Two teams (Red, Teal). Everyone taps the big PULL button (or space on desktop) as fast as they can.
- Server aggregates taps in 100 ms windows: rope position += (red taps − teal taps) × factor, clamped to ±100.
- First team to move the knot to its edge wins the round. Losing team "buys coffee" (flavour text).
- Max round length 40 s; if neither wins, the team ahead wins.

## Anti-cheat
Cap taps per player per second (e.g. 12/s); ignore autoclickers via timing-variance check; count only server-received taps.

## Views
- Phone: giant PULL button, team color, personal tap-rate feedback.
- Host: rope with knot, team lists with per-player pull-rate bars, result banner.

## Bots
Taps at a human-like rate with jitter and fatigue.

## Hidden state / moderation
None.

## Done when
Teams of unequal size are fair (normalize by team size or equalize with bots), the tap cap is enforced server-side, and the result feeds the playlist score.
