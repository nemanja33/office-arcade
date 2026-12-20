---
id: 0022
title: Local QR code encoder and component
role: angular-engineer
status: todo
owner:
size: M
depends_on: [0003]
touches:
  - packages/web/src/app/shared/qr/**
must_not_touch:
  - packages/web/src/app/features/**
  - packages/web/src/app/core/**
  - packages/web/package.json
  - packages/web/src/styles/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/DESIGN.md
  - .claude/rules/accessibility.md
  - .claude/rules/angular-components.md
  - .claude/rules/testing-web.md
---

## Goal
The host screen can show a scannable QR code for the join link without adding a dependency.

## Context
- Decision recorded here: implement a minimal local encoder rather than add a library (no dependency is approved). If after honest effort this proves unreliable, set `status: blocked` and ask the owner to approve a specific vetted package; do not add one yourself.
- Scope: byte mode, error correction level M, versions 1-10 (a join URL is well under 100 bytes), masks 0-7 with penalty scoring, format and version information, Reed-Solomon over GF(256), no Kanji/alphanumeric/numeric modes, no ECI. Pure TS function `encodeQr(text): boolean[][]` (true = dark) in `qr-encoder.ts`, no DOM.
- `QrCode` component: `input.required<string>()` text, `input()` accessible label; renders an inline SVG (single path, `shape-rendering="crispEdges"`, quiet zone of 4 modules, dark modules and light modules both drawn explicitly as dark-on-light in light and dark mode, since scanners expect dark modules on a light background; verify scanability) with `role="img"` and `aria-label`; the URL text is shown by the host page separately for people who cannot scan.

## Non-goals
- No scanning, no download button, no logo overlay, no animations.

## Acceptance criteria
- [ ] Unit tests against the ISO/IEC 18004 worked example(s) or other published reference matrices the agent can cite (name the source in the test) match module for module for at least two inputs, one version 1 and one version 3+. Proof: `pnpm --filter @office-arcade/web test -- qr-encoder`.
- [ ] Structural checks for random inputs of 1-120 bytes: correct size for the chosen version, finder/timing/dark-module patterns present, format-info bits pass BCH validation, the chosen version is the smallest that fits, data longer than capacity throws a typed error. Proof: tests `qr structure`, `qr capacity`.
- [ ] Reed-Solomon: encoding then checking the syndrome of the codeword is zero for several inputs. Proof: test `reed solomon syndromes`.
- [ ] Manual scan check: render `https://example.com/play/ABCD` on screen and scan it with a phone camera; record result and device in the handoff (owner or qa may repeat it). Proof: handoff entry; screenshot of the code at 375 and 1440 px.
- [ ] Component: renders one SVG with `role=img` and an `aria-label`, scales with its container, contrast of dark/light modules is at least 7:1. Proof: component test and screenshots in light and dark (the code stays dark-on-light in both).
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep the encoder in small files (`gf256.ts`, `reed-solomon.ts`, `qr-encoder.ts`, `qr-tables.ts`). Do not copy code from a library from memory; implement from the spec's published tables and cite them.

## Verification commands
- `pnpm --filter @office-arcade/web test -- qr`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
