# Chair Derby

Office-chair racing steered from the phone. Mock: `mocks/3-chair-derby.html` (oval track, 4 chairs, steer left/right + boost). Players: 2–8.

## Rules
- Top-down oval track of dashed lane tape on carpet; chairs auto-roll forward; players steer left/right and trigger a limited boost ("kick off desk").
- 3 laps; first across the line wins; position points for the room score.
- Optional hazards: spilled coffee (slides you), a rolling cart, a bumping rule between chairs.

## Server
Fixed tick 30 Hz. Track is parametric (centre line + width) so new tracks are data. Server integrates position along the track plus lateral offset; collisions are simple circle-circle. Boost has a cooldown/charge enforced server-side.

## Views
- Host: the track, chairs, lap counter, mini standings.
- Phone: two big steer buttons plus boost; tilt steering is a possible later option.

## Bots
Follow the racing line with noise, occasional mistakes, rubber-banding off by default.

## Hidden state / moderation
None; names only.

## Done when
Race is deterministic from inputs + seed (for tests), laps and finish are server-decided, and 4 players plus bots complete a race smoothly at 100–200 ms latency.
