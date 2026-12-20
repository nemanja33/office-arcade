---
paths:
  - "packages/web/**/*.html"
  - "packages/web/**/*.ts"
  - "packages/web/**/*.css"
  - "packages/web/**/*.scss"
  - "games/*/web/**"
---

# Accessibility (WCAG 2.2 AA floor)

- Semantic HTML first; native elements before ARIA. Every interactive thing is a real `<button>`/`<a>`/input, keyboard-operable, with visible focus.
- No icon-only controls: every button, link and option shows words saying what it does. An e2e test checks it.
- Move focus on phase and screen changes; announce results and waiting states with `aria-live="polite"` regions.
- Contrast is checked for every game theme (text 4.5:1, large text and UI 3:1). Never rely on colour alone: add text, shape or icon-with-label.
- Touch targets at least 48 px on the phone; no hover-only behaviour; no drag-only controls without an alternative (cursor games need a keyboard/pointer fallback for testing and accessibility).
- Respect `prefers-reduced-motion` and avoid flashing (the lava warning blink must stay under 3 flashes per second or have a reduced-motion alternative).
- Timers that limit input (write/vote phases) show remaining time visibly, not only by sound or colour.
- Run axe in e2e on every new screen; fix violations, don't suppress them.
