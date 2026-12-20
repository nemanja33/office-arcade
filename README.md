# Office Arcade

A browser party-game platform. Everyone joins a room by code on their phone; a shared screen (TV or laptop) shows the action. One site, one room code, many games. Built for office breaks first, designed to be public and free-to-play.

**Status:** pre-code. The design is documented and eleven static mocks exist. Nothing is built yet.

## Try the mocks
Open `mocks/index.html` in a browser. Each mock shows the shared screen next to the phone controller. They are throwaway HTML with simulated players; the real games will match them.

## The games (all mocked)
Reply All, Cursor Royale (with Herd the Intern, Team Tug-of-War, The Floor Is Lava), Who Pushed to Prod?, Meeting Bingo, Crowd Control, Whisper Sketch, Chair Derby, Blend In. Specs: `docs/games/`.

## Stack
TypeScript everywhere. Angular front end. Cloudflare Durable Objects back end (one room = one actor). pnpm monorepo. See `docs/DECISIONS.md` for why.

## Where things are
- `CLAUDE.md` start here if you are an AI agent
- `docs/ROADMAP.md` what gets built and in what order
- `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TESTING.md`, `docs/SECURITY-AND-MODERATION.md`
- `docs/TICKETS.md` and `docs/AGENT-ROLES.md` how agents pick up and finish work
- `tickets/` the work items
- `mocks/` visual and behavioural reference

## License
Not decided yet; until one is added, all rights are reserved by the author.
