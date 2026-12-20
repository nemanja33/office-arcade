# Games index

All eleven exist only as static mocks in `mocks/` (no networking). Status values: `mock` → `specced` → `in-progress` → `playable` → `shipped`.

Build order (decision D6). Platform Phase 0 blocks all of them.

1. Reply All — `docs/games/reply-all.md` — mock 1 — phase game, no hidden state, free text
2. Cursor Royale — `docs/games/cursor-royale.md` — mock 5 — tick + cursor streaming; rounds below
   - Herd the Intern — `docs/games/herd-the-intern.md` — mock 9
   - Team Tug-of-War — `docs/games/tug-of-war.md` — mock 10
   - The Floor Is Lava — `docs/games/floor-is-lava.md` — mock 11
3. Who Pushed to Prod? — `docs/games/who-pushed-to-prod.md` — mock 4 — hidden roles
4. Meeting Bingo — `docs/games/meeting-bingo.md` — mock 6
5. Crowd Control — `docs/games/crowd-control.md` — mock 8
6. Whisper Sketch — `docs/games/whisper-sketch.md` — mock 2
7. Chair Derby — `docs/games/chair-derby.md` — mock 3
8. Blend In — `docs/games/blend-in.md` — mock 7 — social stealth, hardest

Owner-named flagships: Who Pushed to Prod? and Cursor Royale. Cursor Royale is a game made of rounds; the three round docs are its playlist and share its cursor-streaming plumbing.

## Common requirements (every game)
- Implements `GamePlugin` (see `docs/ARCHITECTURE.md`): server rules (`server/`), Angular host and phone components (`web/`), bot policy, tests.
- Works with at least 2 players via bots; states min/max players.
- `viewFor` leaks nothing hidden; includes a test for it.
- User text goes through moderation (`docs/SECURITY-AND-MODERATION.md`).
- Matches its mock's look and behaviour; verified in a browser at 375 / 768 / 1440 px.
- Keyboard/pointer fallback so it can be tested on one machine.

## Status table
Reply All: mock. Cursor Royale (+3 rounds): mock. Who Pushed to Prod?: mock. Meeting Bingo: mock. Crowd Control: mock. Whisper Sketch: mock. Chair Derby: mock. Blend In: mock.
