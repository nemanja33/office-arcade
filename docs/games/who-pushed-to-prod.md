# Who Pushed to Prod?

Flagship. Spyfall-style bluffing set in an office incident. Mock: `mocks/4-who-pushed-to-prod.html` (shows all phases and both phone views). Players: 4–10 (best 5–8, same room).

## Setup (server)
- Pick a **scenario** (headline + incident log) and a **secret detail** (e.g. "In the kitchen, the coffee machine was broken") from the content pack.
- Assign **1 Pusher** (2 for 9+ players; optional Detective later). Everyone else is an **Engineer**.
- Engineers' phones show the secret detail. The Pusher's phone says they pushed the bad commit and do **not** know the detail.
- Host screen shows only the scenario, never roles or the detail.

## Phases (server-owned timers)
1. **Alibis (~60 s).** Each player types one sentence about where they were, without stating the detail outright. Host shows who has submitted.
2. **Discuss (~90 s).** Alibis shown on the host screen; players accuse and defend out loud. Phones show the alibi list.
3. **Vote (~20 s).** Secret vote on each phone (not for yourself). Tally hidden until the reveal.
4. **Result.** Reveal tally, the Pusher and the secret detail.

## Scoring
- Pusher caught: each Engineer +1. Wrong person chosen: Pusher +1 and the wrongly accused is out next round.
- If caught, the Pusher may guess the secret detail from a multiple choice for +1 bonus.
- 3–5 rounds, rotating Pusher; most points wins.

## Hidden state (critical)
Roles, the secret detail (Engineers only), individual votes until reveal, and alibis during the Alibis phase (others see only "submitted"). `viewFor` must have a test proving a non-Pusher view never contains the Pusher id and the Pusher view never contains the detail.

## Bots
Bot Engineers write plausible alibis from per-detail templates; a bot Pusher writes a deliberately vague one. Bots vote with some noise towards the vaguest alibi.

## Moderation
Alibis are free text: caps, filter, report. Names filtered.

## Content
Scenario and detail packs are data (JSON) so the team can add in-jokes. All PG by default.

## Done when
Full 4-phase loop works across real browsers; secrecy tests pass; Pusher-bonus guess implemented; content pack of ≥ 15 scenarios.
