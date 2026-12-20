# Blend In

Social stealth in an office. Mock: `mocks/7-blend-in.html`. Players: 4–10 humans + ~20 NPCs. The riskiest build; last in the order.

## Why
Social stealth (SpyParty, Hidden In Plain Sight, Unspottable) is a small indie niche and not instant-join browser play; none is office-themed (see `docs/RESEARCH.md`).

## Rules
- A top-down office floor is full of wandering NPC coworkers. Each player controls one figure that looks identical to the NPCs.
- Each player has a **secret errand** (e.g. stand by the plant for 4 s, visit the printer then the kitchen). Completing errands scores points.
- One player (or rotating) is **Security**: they see the floor with no markers and can accuse a figure. Catching a human removes them; accusing an NPC costs Security a life.
- Round ends when Security is out of lives, errands are all done, or the timer ends.

## Server
Tick 20–30 Hz. Server moves NPCs with believable wander behaviour (pause, walk, cluster) and **must make human movement statistically similar** or it's trivially solvable: tune NPC speeds and pauses against human input, cap human speed and acceleration.

## Hidden state (critical)
Which figures are human is never sent as such. Each human's own phone gets a private "you are this figure" marker; the host and Security views contain no distinguishing data. `viewFor` tests must prove that positions are the only information shared. Also check for side-channels (message timing, id ordering, spawn positions) that reveal humans.

## Bots
Fill Security seat; bot humans path to their errands while mimicking NPC pacing.

## Moderation
Names only.

## Risks to resolve in the spec ticket
Is it fun with only 4–5 humans? Is Security solvable by watching for "purposeful" movement? Playtest the mock logic before committing to the full build.

## Done when
A playtest with 5 real players shows Security neither always wins nor always loses, and the secrecy tests pass.
