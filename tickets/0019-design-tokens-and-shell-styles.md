---
id: 0019
title: Design tokens and shell styles
role: angular-engineer
status: todo
owner:
size: M
depends_on: [0003]
touches:
  - packages/web/src/styles/**
  - packages/web/src/index.html
must_not_touch:
  - packages/web/src/app/**
  - packages/shared/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/DESIGN.md
  - .claude/rules/angular-components.md
  - .claude/rules/signals-and-templates.md
  - .claude/rules/accessibility.md
  - .claude/rules/ui-verification.md
---

## Goal
One `tokens.css` implements every token name in `docs/DESIGN.md` for the shell in light and dark, with the `--game-*` theming hook and base styles, so no component ever hard-codes a colour, spacing, radius, size or z-index.

## Context
- Token names are fixed by `docs/DESIGN.md`: colors, `--space-1..8`, `--radius-s/m/l`, `--text-s..xl`, `--z-base/overlay/modal/toast`, `--motion-fast/base`, focus ring. Values are yours: neutral, calm shell; choose a restrained accent.
- Light and dark via `prefers-color-scheme` with `color-scheme` set; no theme switcher in Phase 0.
- Game theming hook: `--game-bg --game-surface --game-ink --game-accent --game-accent-2 --game-font-display` defaults map to the shell tokens; a game root element overrides them. Provide a documented utility class `.game-root` that applies `background: var(--game-bg)`, `color: var(--game-ink)` and the display font var.
- Fonts: system font stack for the shell (self-hosting fonts is a later decision; do not link a CDN).
- Base styles: reset, `:focus-visible` ring using the token, `prefers-reduced-motion` guard, minimum 48px touch target utility `.tap-target`, button and input base styles (words not icons), visually-hidden utility, `.stack`/`.cluster` layout helpers. Plain CSS (no SCSS features needed).
- `index.html` gets viewport meta (`viewport-fit=cover`, no zoom lock), `lang="en"`, title, and `color-scheme` meta.

## Non-goals
- No components, no per-game palettes (games use their mock's values via manifests), no icon set, no theme toggle.

## Acceptance criteria
- [ ] Every token name listed in `docs/DESIGN.md` exists in `tokens.css` for light and dark. Proof: unit test `tokens are complete` reads `tokens.css` and checks each name (list embedded in the test).
- [ ] Contrast: text vs background, muted text vs background, accent button text vs accent, danger and success vs background all meet 4.5:1 (UI boundaries 3:1) in both modes. Proof: unit test `shell contrast` parses the token hex values and computes WCAG ratios; failures name the pair.
- [ ] No literal colors outside `tokens.css`: Proof: `grep -rEn '#[0-9a-fA-F]{3,8}|rgb\(|hsl\(' packages/web/src --include=*.css --include=*.html --include=*.ts` shows only `tokens.css` and tests.
- [ ] `.game-root` with overridden `--game-*` values renders the override, with none renders the shell default. Proof: component-less unit test using a DOM fixture and `getComputedStyle`, or screenshots of both in the handoff.
- [ ] (UI) Matches `docs/DESIGN.md` (there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel); checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report. Evidence: temporary stub-page content showing every token (buttons, inputs, focus ring, text scale, spacing) screenshotted in light and dark, then reverted.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep it one `tokens.css` plus `base.css`, imported from `styles/index.css` (created by 0003). Do not edit `app/**`; if a stub page is needed for screenshots, revert it before finishing.

## Verification commands
- `pnpm --filter @office-arcade/web test`
- `pnpm --filter @office-arcade/web build`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
