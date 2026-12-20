import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The unit tests run in Node, so the stylesheets can be read straight from disk.
const stylesDir = resolve(process.cwd(), 'src/styles');
const tokensCss = readFileSync(resolve(stylesDir, 'tokens.css'), 'utf8');
const baseCss = readFileSync(resolve(stylesDir, 'base.css'), 'utf8');

const REQUIRED_TOKENS = [
  '--color-bg',
  '--color-surface',
  '--color-ink',
  '--color-ink-muted',
  '--color-accent',
  '--color-danger',
  '--color-success',
  '--color-focus',
  '--focus-ring',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `--space-${n}`),
  '--radius-s',
  '--radius-m',
  '--radius-l',
  '--text-s',
  '--text-m',
  '--text-l',
  '--text-xl',
  '--z-base',
  '--z-overlay',
  '--z-modal',
  '--z-toast',
  '--motion-fast',
  '--motion-base',
  '--game-bg',
  '--game-surface',
  '--game-ink',
  '--game-accent',
  '--game-accent-2',
  '--game-font-display',
];

/** Declarations of a CSS block as name -> value. */
function declarations(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
    map.set(m[1] ?? '', (m[2] ?? '').trim());
  return map;
}

function blocks(): { light: Map<string, string>; dark: Map<string, string> } {
  const darkStart = tokensCss.indexOf('@media (prefers-color-scheme: dark)');
  expect(darkStart).toBeGreaterThan(0);
  const light = declarations(tokensCss.slice(0, darkStart));
  const dark = new Map(light);
  for (const [k, val] of declarations(tokensCss.slice(darkStart))) dark.set(k, val);
  return { light, dark };
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channel = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('design tokens', () => {
  it('tokens are complete', () => {
    const { light, dark } = blocks();
    for (const name of REQUIRED_TOKENS) {
      expect(light.has(name), `${name} missing from light`).toBe(true);
      expect(dark.has(name), `${name} missing from dark`).toBe(true);
    }
    // dark mode overrides every colour so no light value leaks through
    const darkOnly = declarations(
      tokensCss.slice(tokensCss.indexOf('@media (prefers-color-scheme: dark)')),
    );
    for (const name of [...light.keys()].filter((k) => k.startsWith('--color-'))) {
      expect(darkOnly.has(name), `${name} not overridden in dark`).toBe(true);
    }
    expect(tokensCss).toContain('color-scheme: light dark');
  });

  it('game hooks default to the shell tokens', () => {
    const { light } = blocks();
    expect(light.get('--game-bg')).toBe('var(--color-bg)');
    expect(light.get('--game-surface')).toBe('var(--color-surface)');
    expect(light.get('--game-ink')).toBe('var(--color-ink)');
    expect(light.get('--game-accent')).toBe('var(--color-accent)');
    expect(light.get('--game-font-display')).toBe('var(--font-body)');
  });

  it('.game-root applies the game hooks', () => {
    const rule = /\.game-root\s*\{([^}]*)\}/.exec(baseCss)?.[1] ?? '';
    expect(rule).toContain('background: var(--game-bg)');
    expect(rule).toContain('color: var(--game-ink)');
    expect(rule).toContain('font-family: var(--game-font-display)');
  });

  it('shell contrast', () => {
    const { light, dark } = blocks();
    const text: [string, string][] = [
      ['--color-ink', '--color-bg'],
      ['--color-ink', '--color-surface'],
      ['--color-ink-muted', '--color-bg'],
      ['--color-ink-muted', '--color-surface'],
      ['--color-accent-ink', '--color-accent'],
      ['--color-accent', '--color-bg'],
      ['--color-accent', '--color-surface'],
      ['--color-danger', '--color-bg'],
      ['--color-danger', '--color-surface'],
      ['--color-success', '--color-bg'],
      ['--color-success', '--color-surface'],
    ];
    const ui: [string, string][] = [
      ['--color-border', '--color-bg'],
      ['--color-border', '--color-surface'],
      ['--color-focus', '--color-bg'],
      ['--color-focus', '--color-surface'],
    ];
    for (const [mode, tokens] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      const get = (name: string): string => {
        const value = tokens.get(name);
        if (!value || !/^#[0-9a-f]{6}$/i.test(value))
          throw new Error(`${mode} ${name} is not a hex colour: ${value}`);
        return value;
      };
      for (const [fg, bg] of text) {
        expect(ratio(get(fg), get(bg)), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const [fg, bg] of ui) {
        expect(ratio(get(fg), get(bg)), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('no literal colours outside tokens.css', () => {
    expect(baseCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });
});
