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

## Under-served formats (second research pass)
The mainstream is crowded, so we looked for formats that are not saturated:
- **Shared-cursor play** exists mostly as sandboxes and demos ([Cursor Camp](https://contra.com/community/uCNmj33C-interactive-rive-animation-for-real-time-multiplayer), [Cursor Wars](https://gamedev.net/blogs/entry/2298342-cursor-wars-what-if-your-cursor-was-the-player), [Mouse Pointer Multiplayer](https://ripmoney911.itch.io/pointer-multiplayer), shared pixel canvases). We found no structured, scored, room-code cursor party game with a host screen. This became Cursor Royale.
- **Social stealth** (SpyParty, Hidden In Plain Sight, Unspottable) is a small indie niche, mostly downloads, none office-themed ([GamesRadar](https://www.gamesradar.com/inside-the-revival-of-social-stealth-games/)). This became Blend In.
- **Room-code hubs** ([Kwadrans](https://github.com/figielak/kwadrans), [Table Party](https://www.codehype.ai/product/table-party)) mostly bundle classic clones. Kwadrans' daily challenge is a retention idea worth noting.
- Caveat: search tools are weak for niches. "Gap" means "we did not find one", not proof none exists.

## Mocks (all 11, `mocks/index.html`)
Reply All, Whisper Sketch, Chair Derby, Who Pushed to Prod?, Cursor Royale, Meeting Bingo, Blend In, Crowd Control, Herd the Intern, Team Tug-of-War, The Floor Is Lava. Specs in `docs/games/`.

## Questions answered since
- Platform with several games or one flagship? A platform; games are built one at a time.
- Backend? Cloudflare Durable Objects (see `docs/DECISIONS.md`).
- Still open: content tone, licence, name.
