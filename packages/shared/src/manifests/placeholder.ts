import type { GameManifest } from '../plugin/types';

/** Neutral shell-like theme; real games take theirs from their mock. */
export const placeholderManifest = {
  id: 'placeholder',
  title: 'Placeholder game',
  blurb: 'A tiny test game that exercises the lobby, voting and results.',
  players: { min: 2, max: 8 },
  tick: false,
  needsText: true,
  theme: {
    bg: '#14161c',
    surface: '#1f232d',
    ink: '#f3f4f6',
    accent: '#7c9cff',
    accent2: '#f5b84b',
    fontDisplay: 'system-ui, sans-serif',
  },
} as const satisfies GameManifest;
