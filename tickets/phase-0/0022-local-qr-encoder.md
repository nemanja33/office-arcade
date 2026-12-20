---
id: 0022
title: Local QR code encoder and component
role: angular-engineer
status: review
owner: claude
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
- What changed (`packages/web/src/app/shared/qr/`): `gf256.ts`, `reed-solomon.ts`, `qr-tables.ts` (level M, versions 1-10: block structure, alignment centres, remainder bits), `qr-encoder.ts` (`encodeQr(text): boolean[][]`, `encodeQrDetailed`, typed `QrCapacityError`), `qr-code.ts` (`QrCode`, selector `app-qr-code`, inputs `text` (required) and `label`), tests and `qr-reference.fixture.ts`. Screenshots: `tickets/phase-0/evidence/0022/qr-{light,dark}-{375,1440}.png`.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (web: 41 tests). No dependency added.
- Reference proof (the ticket's first criterion): the spec's own worked example is numeric mode, which is out of scope, so the module-for-module reference is an independent implementation: python-qrcode 8.2 (already installed on this machine), run with error correction M, byte mode, no border, the same version and the same mask. Six inputs match exactly: v1 (`Hello`, and a 3-character UTF-8 case), v3 (`https://example.com/play/ABCD`), v6 (102 bytes, 4 interleaved blocks), v7 (120 bytes, first version with version information) and v8 (150 bytes, blocks of two different sizes). The matrices are stored in `qr-reference.fixture.ts` so CI needs no Python. Also tested: format words (level M mask 0 is `101010000010010`; version words for 7-10 from Annex D), and the Reed-Solomon known answer of the standard's worked example (data `16 32 12 86 97 128 236 17 ...`, EC `165 36 212 193 237 54 199 135 44 85`). Named tests: `qr structure`, `qr capacity`, `reed solomon syndromes`.
- **Manual phone scan: not done.** I have no camera or phone here, and no QR decoder is installed (no OpenCV, zbar or `BarcodeDetector` in headless Chromium). The substitute evidence is the exact match with an independent encoder above. Please scan `tickets/phase-0/evidence/0022/qr-light-1440.png` (it encodes `https://example.com/play/ABCD`) with a phone camera and record the device here before relying on it.
- Decisions and deviations:
  1. Mask choice: our encoder scores masks with the four ISO penalty rules. python-qrcode's own best-mask choice differs from ours on 3 of the 6 inputs (its penalty function is a known approximation), so the fixture pins our mask. Any mask scans; this only affects how optimal the pattern is.
  2. Colours: the component forces `color-scheme: light` on its host and fills with the `Canvas` and `CanvasText` system colours, which are white and black in every theme. This avoids literal colours (the project forbids them outside `tokens.css`, and `styles/**` is off limits for this ticket). Computed fills were rgb(255,255,255) and rgb(0,0,0) in light and dark; contrast 21:1.
  3. The screenshots use a static page that inlines the SVG the component produces (same path, same CSS), because the component is not on any route yet (0023 uses it). axe: 0 violations; console clean.
  4. Text longer than version 10 allows (213 bytes) renders nothing instead of an unscannable code; the encoder itself throws `QrCapacityError`.
  5. Non-null assertions (`!`) are used in the matrix code on indices that are in range by construction; lint accepts them.
- Follow-up tickets proposed: none.
