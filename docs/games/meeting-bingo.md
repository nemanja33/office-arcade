# Meeting Bingo

Plays during a real meeting; first full line wins. Mock: `mocks/6-meeting-bingo.html`. Players: 2–50 (everyone in the meeting), no host screen needed. Remote-friendly by design.

## Rules
- Each player gets a unique 5×5 card from a buzzword pool, free space in the center (mock text: "someone says 'Hi, I'm late'").
- Players tap a square when they hear the phrase. First valid line (row, column, diagonal) calls BINGO; the server verifies the card and the marked squares and announces the winner to the room.
- Multiple winners possible in one meeting: first by server timestamp wins the round; others place second, third.
- Live "N away" status per player is shown on the host and optionally on phones.

## Server
Server generates and stores each card (clients cannot invent squares), validates a claimed line against the server copy of marks. Cards use a seeded shuffle so a card can be re-sent on reconnect.

## Anti-cheat / trust
Marking is honour system by nature (nobody can verify a phrase was said). Option: a "challenge" button letting the room vote to reject a claim; decide in the spec ticket.

## Content
Packs of 24+ phrases per theme (all-hands, standup, sales call). Hosts can add custom phrases (moderated).

## Bots
Mark squares at random intervals so a lone tester sees live "N away" updates.

## Done when
Card generation is unique per player and deterministic per seed, bingo detection is unit-tested for all 12 lines, and a claim cannot be faked from the client.
