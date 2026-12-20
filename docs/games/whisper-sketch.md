# Whisper Sketch

Drawing telephone (Gartic-Phone-style): write, draw, guess, reveal the chain. Mock: `mocks/2-whisper-sketch.html` (the drawing pad really draws). Players: 3–12. This is the most established format of our set; differentiate with office prompts and a fast reveal.

## Rules
1. Everyone writes a starting prompt (or gets one).
2. Each chain rotates among players: draw the prompt (~60 s) → next player guesses the drawing in words (~30 s) → next draws that guess … for N steps (N = players, capped at 6).
3. **Reveal:** each chain is played back step by step on the host screen, author names shown. Players vote funniest chain/step; points to authors.

## Server
Stores drawings as stroke lists (not images): `{color, width, points[]}` with caps on strokes and points. Server controls rotation and timers; players only ever see the single item handed to them until the reveal.

## Hidden state
Everything except your assigned item until reveal.

## Bots
Draw simple canned doodles; guess from a word pool.

## Moderation (highest-risk game)
Free text and free drawing. Server-side caps, text filter, a host "skip this item" control, report button on reveal, and a family-friendly default. Consider stroke-only rendering (no uploads) to avoid image abuse.

## Done when
A full 5-player chain works, reconnect mid-draw preserves strokes, the reveal replays strokes with timing, and caps are enforced server-side.
