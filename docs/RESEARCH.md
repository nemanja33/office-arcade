# Office party browser game: research notes

## What exists
- **Jackbox** (Quiplash, Fibbage, Drawful): the TV is the stage and phones are controllers. Join with a room code. Anyone past the player cap joins as "Audience" and votes. Players are set up as "the stars of the show", and the design aims for Seinfeld-level broad appeal.
- **skribbl.io / Gartic Phone**: pure browser games. Room code or link, no account and no install. Gartic Phone's comedy is the *reveal* at the end, when the telephone chain is played back.
- **AirConsole, Draw Party, PadlessBox, Crowded**: "phone is the controller" platforms. They prove the join-by-code model works without installs.
- **Couch chaos** (Overcooked, Duck Game, Move or Die): short, loud, physical, and the player who loses is still laughing.

## What the sources say makes them work
1. Zero friction: a link plus a 4-letter code, nothing else.
2. The funny moment is staged *for the room* (a reveal or a vote), not for the individual player.
3. Spectators are players too (audience voting), so nobody sits out and late joiners are fine.
4. Short rounds and a content pack that can be swapped out.
5. Phone-as-controller keeps eyes on a shared screen, which makes the room part of the game.

## Gaps and caveats
- The search results had nothing office-specific, so the office angle below is our hypothesis rather than researched.
- Nothing verified on Duck Game / Move or Die / Codenames Online, so I didn't draw conclusions from them.
- Viral and engagement claims came from listicles. Treat them as unverified.

## Our angle (hypothesis)
Games that borrow the *shared office experience* as material: meetings, mute buttons, Friday deploys, chairs. Jokes land harder when everyone knows the setting. They need to be PG, short enough for a 10-minute break, and playable by 3 to 20 people, with remote coworkers joining by link.

## Mocks (open `mocks/index.html`)
1. Reply All: caption duel with audience voting (Quiplash-style)
2. Whisper Sketch: drawing telephone (Gartic-style)
3. Chair Derby: realtime phone-steered chair race (couch chaos)
4. Who Pushed to Prod?: hidden-role deduction (Werewolf / Among Us)
5. Cursor Royale: everyone's a cursor on one shared screen, with pop-the-target chaos
6. Meeting Bingo: plays during *real* meetings, first line wins

## Open questions
- Does the team want a platform with several mini-games, or one flagship game?
- Realtime networking: small Node/WebSocket room server vs. hosted (PartyKit, Supabase Realtime)?
- Content tone: how spicy can the prompts be at work?
