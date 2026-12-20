# Reply All

Quiplash-style caption duel with office prompts. Mock: `mocks/1-reply-all.html`. Players: 3–12 (+ audience voters).

## Rules
1. Server picks N prompts from a content pack (e.g. "The worst thing to hear right after 'Can everyone see my screen?'").
2. **Write phase (~45 s):** each player gets 2 prompts and types a short answer.
3. **Duel phase:** per prompt, two answers are shown side by side on the host screen, authors hidden. Everyone except the two authors votes on their phone (audience may vote).
4. **Reveal:** vote bars animate, authors revealed. Points per vote share, bonus for a sweep.
5. 5 rounds by default, then results and back to lobby.

## Hidden state
Authors of answers until reveal; votes until the duel closes. Players cannot vote for their own answer (server-enforced).

## Phone / host views
- Phone: answer box with char limit and timer; vote buttons (two big options); "waiting" states.
- Host: prompt big, two answer cards, live "x of n voted", bars on reveal.

## Bots
Bots submit answers from a canned pack and vote randomly weighted to shorter/funnier-tagged answers.

## Moderation
Free text every round: length cap (~120 chars), filter, report-answer button, host can hide an answer (counts as forfeited). Prompts come from reviewed packs only.

## Edge cases
Player disconnects mid-write (auto-submit a canned bot answer), odd player counts (some players answer extra prompts), ties.

## Done when
Playable end to end across 4+ real browsers with a bot filling seats, vote privacy tested, moderation hooks wired.
