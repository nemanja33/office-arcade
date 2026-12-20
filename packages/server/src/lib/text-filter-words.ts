// Data only. Small and conservative on purpose; the owner reviews this list before public launch
// (content tone is an open decision in docs/DECISIONS.md). Keep it free of anything you would not
// want quoted in logs, and never add words to tests: tests inject harmless words instead.

export type WordTier = 'mild' | 'strong';
export type WordMatch = 'whole' | 'root';

export interface WordEntry {
  readonly word: string;
  /** `mild` entries are allowed when the room turns family-friendly off; `strong` never are. */
  readonly tier: WordTier;
  /** `root` matches inside a longer word; `whole` only a complete word (avoids Scunthorpe cases). */
  readonly match: WordMatch;
}

const strongRoot = (...words: string[]): WordEntry[] =>
  words.map((word) => ({ word, tier: 'strong', match: 'root' }));
const strongWhole = (...words: string[]): WordEntry[] =>
  words.map((word) => ({ word, tier: 'strong', match: 'whole' }));
const mildWhole = (...words: string[]): WordEntry[] =>
  words.map((word) => ({ word, tier: 'mild', match: 'whole' }));

export const BLOCKED_ENTRIES: readonly WordEntry[] = [
  // Explicit profanity that does not occur inside ordinary words.
  ...strongRoot('fuck', 'bullshit', 'motherfucker'),
  ...strongWhole(
    'cunt',
    'cunts',
    'shit',
    'shits',
    'shitty',
    'whore',
    'whores',
    'porn',
    'rapist',
    'rape',
  ),
  // Slurs and hate terms: blocked in every mode.
  ...strongWhole(
    'nigger',
    'niggers',
    'nigga',
    'niggas',
    'faggot',
    'faggots',
    'fag',
    'retard',
    'retarded',
    'kike',
    'spic',
    'chink',
    'tranny',
    'dyke',
    'nazi',
    'hitler',
  ),
  // Mild profanity: only blocked while family-friendly is on (the default).
  ...mildWhole(
    'ass',
    'arse',
    'asshole',
    'bastard',
    'bitch',
    'crap',
    'damn',
    'dick',
    'piss',
    'slut',
    'cock',
    'pussy',
    'penis',
    'vagina',
    'boob',
    'boobs',
  ),
];

/** Names no player may take, to stop impersonation of the platform or the host. */
export const RESERVED_NAMES: readonly string[] = [
  'host',
  'admin',
  'administrator',
  'moderator',
  'mod',
  'system',
  'server',
  'staff',
  'officearcade',
];
