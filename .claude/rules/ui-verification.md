---
paths:
  - "packages/web/**/*.html"
  - "packages/web/**/*.css"
  - "packages/web/**/*.scss"
  - "games/*/web/**"
---

# UI verification (required for every UI change)

1. Run the dev server (`pnpm dev`).
2. Open the screen in a real browser (Playwright MCP). For game views open the host and at least two phone contexts.
3. Screenshot at 375, 768 and 1440 px (phone views at 375 first), light and dark where the shell supports it. Compare to the game's mock in `mocks/`; fix differences unless the ticket says otherwise.
4. Check the console: no errors or Angular runtime warnings (`NG0100`, etc.).
5. Keyboard pass: tab through, activate with Enter/Space, focus visible.
6. Run an accessibility snapshot / axe on the new screen.
7. Test the reconnecting and waiting states (kill and restore the connection).
8. Attach the screenshots and findings to the ticket's handoff report. Passing unit tests alone never means UI work is done.
