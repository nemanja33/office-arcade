# Crowd Control

The whole room steers one character; inputs are averaged. Mock: `mocks/8-crowd-control.html`. Players: 2–16. Cooperative (everyone vs the course).

## Rules
- One shared blob on a side-scrolling or arena course with moving hazards and a goal flag.
- Each player's phone is a d-pad. Each tick the server sums every player's direction vector and moves the blob by the average (speed scaled by `avg magnitude`).
- Hit a hazard → blob resets to the start, attempts +1. Reach the flag → time recorded; best time shown. Then harder level or next course.
- Optional **saboteur** (a bot, or a hidden player in a later variant) pulls the wrong way, making crowd coordination matter.

## Views
- Host: the course, blob with a coloured arrow per player around it, crew list with each player's current direction.
- Phone: d-pad, your current pull, attempts and best time.

## Server
Tick 20–30 Hz. Input is state ("held direction"), not events, so a dropped packet doesn't stall a player. The server clamps magnitude per player to 1.

## Bots
Pull toward the goal with noise; one configurable saboteur.

## Hidden state / moderation
None (unless the hidden-saboteur variant is built: then it needs `viewFor` secrecy like Who Pushed).

## Tuning notes
8 players: speed ~3.4 px/tick at 60 Hz equivalent felt fine. Course design matters more than raw speed; levels should be data.

## Done when
Averaging is tested (n=1, n=8, opposing votes cancel), levels are data-driven, and it is fun with two real players plus bots.
