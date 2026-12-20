# Design system and UI rules

The eleven mocks each use their own palette to find a feel. The product needs one system so the shell is coherent while each game keeps its own personality.

## Two layers
1. **Shell (platform):** join page, lobby, host chrome, phone chrome, results. Neutral and calm so games can shine. Defined once with CSS custom properties in `packages/web/src/styles/tokens.css`.
2. **Game theme:** each game sets its own palette and display type by overriding a small set of tokens on its root element (`--game-bg`, `--game-surface`, `--game-ink`, `--game-accent`, `--game-accent-2`, `--game-font-display`). Games never hard-code colors; they supply theme values taken from their mock.

## Tokens (names fixed now, values set in the scaffold ticket)
Color: `--color-bg`, `--color-surface`, `--color-ink`, `--color-ink-muted`, `--color-accent`, `--color-danger`, `--color-success`, focus ring. Space scale `--space-1..8`. Radius `--radius-s/m/l`. Type scale `--text-s..xl`. Z-index scale `--z-base/overlay/modal/toast`. Motion `--motion-fast/base`. Any hard-coded color, spacing or z-index in a component is a defect.

## Rules
- **Phone first.** The phone controller is the primary UI: one-thumb reach, large targets (≥ 48 px), no hover dependence, works in portrait and landscape, never scrolls during play.
- **Host screen is read from across a room:** large type, high contrast, no small text for anything players must read during play.
- **Accessibility:** WCAG 2.2 AA floor; semantic HTML; everything keyboard-operable (needed to test on one machine); visible focus; contrast checked for every game theme; `prefers-reduced-motion` respected (mocks already do for key animations); never rely on color alone (use shape/text too).
- **Fonts:** the mocks load Google Fonts from a CDN for speed. Production self-hosts fonts (privacy, speed, offline-safe) and limits each game to at most two families.
- **Copy:** sentence case, plain verbs, errors say what happened and what to do. Buttons name the action. Keep an action's name the same across the flow.
- **States:** every async view handles loading, error, empty and success. Reconnecting and "waiting for host" states are first-class screens.
- **Match the mock:** a game's mock is the visual and behavioural reference. Improvements need a note in the ticket.

## Verification
Check in a real browser at 375, 768 and 1440 px, light and dark where the shell supports it, console clean, keyboard pass, and an accessibility snapshot on each new screen. Attach screenshots to the handoff report.
