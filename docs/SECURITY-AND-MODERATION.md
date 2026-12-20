# Security and moderation

Public free-to-play means strangers will find rooms and type things. Treat every client byte as hostile.

## Server authority
- Validate every intent with the zod schema, then against game state (right phase? right player? allowed target?). Reject silently or with a typed error; never throw into the room loop.
- Hidden information leaves the server only through `viewFor`. Add a test per game that asserts other players' views contain no hidden fields (roles, secret votes, unrevealed alibis, other players' private prompts).
- Player identity = server-issued id + private reconnect token. Never accept a player id from the client.

## Rooms and codes
- 4 letters, no ambiguous characters (no I/O/0/1), unguessable enough for casual use; rooms expire when empty. Rate-limit join attempts per IP to blunt code scanning.
- Max players per room and per game enforced server-side.
- Host controls: kick, lock room, end game. Players can report a name or an answer.

## User text
Names, Reply All answers, Whisper Sketch guesses, Who Pushed alibis, and drawings are untrusted.
- Length caps and character normalization on the server.
- Name and text filter (profanity/slurs/impersonation) with a conservative default; a "family-friendly" room setting is on by default.
- Render as text, never as HTML. No user content in URLs or logs without escaping.
- Drawings: size and stroke-count caps; no external images.

## Rate limiting
Per connection: message rate cap, payload size cap, intent-per-phase cap (e.g. one vote). Excess drops the message; repeated abuse disconnects.

## Privacy
Guest play with no accounts. Store nothing about players beyond the room lifetime until accounts are a decided feature. No third-party scripts until the ads decision.

## Legal and privacy (decide before public launch)
- Public site with ads later: privacy policy, cookie/consent handling (GDPR/ePrivacy for EU visitors), and no ad or analytics scripts before consent.
- Children: the product is office-oriented but public; decide the minimum age and whether the family-friendly default is enforced.
- User-generated content: terms of use, a report flow, and a way to remove content on request.
- Data: guests only, nothing kept after the room ends, no IP storage beyond rate-limit counters. Re-check if accounts or leaderboards are added.
- Licence for the repository is undecided.

## Before launch (checklist, not yet done)
- Verify Durable Objects limits and costs; add a per-room cost guard (idle timeout, max duration).
- Abuse report flow and an owner-visible log.
- Content packs reviewed for tone.
