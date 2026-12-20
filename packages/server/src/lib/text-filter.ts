import { NAME_MAX_LENGTH, TEXT_MAX_LENGTH, normalizeText } from '@office-arcade/shared';
import {
  BLOCKED_ENTRIES,
  RESERVED_NAMES,
  type WordEntry,
  type WordMatch,
  type WordTier,
} from './text-filter-words';

export type FilterFailure = 'EMPTY' | 'TOO_LONG' | 'BLOCKED' | 'RESERVED';

/** `reason` is for logs and tests only; the wire error is INVALID with no explanation. */
export type FilterResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: FilterFailure };

export type ExtraBlocked =
  string | { readonly word: string; readonly tier?: WordTier; readonly match?: WordMatch };

export interface TextFilterOptions {
  /** On by default. Off allows `mild` entries only; slurs and reserved names stay blocked. */
  readonly familyFriendly?: boolean;
  readonly extraBlocked?: readonly ExtraBlocked[];
}

export interface TextFilter {
  checkName(raw: string): FilterResult;
  checkText(raw: string, options?: { readonly maxLength?: number }): FilterResult;
  /** True if this single word (after folding) is on the active blocked list. */
  isBlockedWord(word: string): boolean;
}

const LOOKALIKES: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '@': 'a',
  $: 's',
};

/** Comparison form only: case-fold, strip accents, map look-alikes, drop everything but a-z. */
function fold(word: string): string {
  const stripped = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '');
  let out = '';
  for (const ch of stripped) out += LOOKALIKES[ch] ?? ch;
  return out.replace(/[^a-z]/g, '');
}

/** Runs of the same letter become one letter: "baaad" -> "bad". */
const reduce = (word: string): string => word.replace(/(.)\1+/g, '$1');

/** Reduced forms are only trusted for longer words: "ass" reduced is "as", a real word. */
const MIN_REDUCED_LENGTH = 4;

interface CompiledEntry {
  readonly exact: string;
  readonly reduced: string | null;
  readonly match: WordMatch;
  readonly tier: WordTier;
}

function compile(entry: WordEntry): CompiledEntry | null {
  const exact = fold(entry.word);
  if (exact.length === 0) return null;
  const reduced = reduce(exact);
  return {
    exact,
    reduced: reduced.length >= MIN_REDUCED_LENGTH ? reduced : null,
    match: entry.match,
    tier: entry.tier,
  };
}

function toEntry(extra: ExtraBlocked): WordEntry {
  if (typeof extra === 'string') {
    return { word: extra, tier: 'strong', match: fold(extra).length >= 5 ? 'root' : 'whole' };
  }
  return { word: extra.word, tier: extra.tier ?? 'strong', match: extra.match ?? 'whole' };
}

/**
 * Candidate forms for a text: every whitespace-separated word, plus runs of single characters
 * joined ("b a d" -> "bad") so spacing out letters does not evade the list.
 */
function candidates(text: string): string[] {
  const out: string[] = [];
  let run = '';
  let runLength = 0;
  const flush = (): void => {
    if (runLength > 1) out.push(run);
    run = '';
    runLength = 0;
  };
  for (const raw of text.split(' ')) {
    const folded = fold(raw);
    if (folded.length === 0) continue;
    out.push(folded);
    if (folded.length === 1) {
      run += folded;
      runLength++;
    } else {
      flush();
    }
  }
  flush();
  return out;
}

const codePoints = (s: string): number => [...s].length;

/** Each call builds its own compiled lists: two filters never share state. */
export function createTextFilter(options: TextFilterOptions = {}): TextFilter {
  const familyFriendly = options.familyFriendly ?? true;
  const entries = [...BLOCKED_ENTRIES, ...(options.extraBlocked ?? []).map(toEntry)]
    .map(compile)
    .filter((e): e is CompiledEntry => e !== null)
    .filter((e) => familyFriendly || e.tier === 'strong');
  const reserved = RESERVED_NAMES.map((n) => ({ exact: fold(n), reduced: reduce(fold(n)) }));

  const matchesForm = (candidate: string, form: string, match: WordMatch): boolean =>
    match === 'whole' ? candidate === form : candidate.includes(form);

  const blockedCandidate = (candidate: string): boolean => {
    const reducedCandidate = reduce(candidate);
    return entries.some(
      (e) =>
        matchesForm(candidate, e.exact, e.match) ||
        (e.reduced !== null && matchesForm(reducedCandidate, e.reduced, e.match)),
    );
  };

  const isBlocked = (text: string): boolean => candidates(text).some(blockedCandidate);

  const isReserved = (text: string): boolean => {
    const words = candidates(text);
    const reducedWord = (w: string): string => (w.length >= MIN_REDUCED_LENGTH ? reduce(w) : w);
    const compact = fold(text);
    return (
      words.some((w) =>
        reserved.some(
          (r) =>
            w === r.exact || (r.exact.length >= MIN_REDUCED_LENGTH && reducedWord(w) === r.reduced),
        ),
      ) || reserved.some((r) => r.exact.length >= 8 && compact.includes(r.exact))
    );
  };

  const check = (raw: string, maxLength: number, name: boolean): FilterResult => {
    const text = normalizeText(raw);
    if (text.length === 0) return { ok: false, reason: 'EMPTY' };
    if (codePoints(text) > maxLength) return { ok: false, reason: 'TOO_LONG' };
    if (name && isReserved(text)) return { ok: false, reason: 'RESERVED' };
    if (isBlocked(text)) return { ok: false, reason: 'BLOCKED' };
    return { ok: true, text };
  };

  return {
    checkName: (raw) => check(raw, NAME_MAX_LENGTH, true),
    checkText: (raw, opts) =>
      check(raw, Math.min(opts?.maxLength ?? TEXT_MAX_LENGTH, TEXT_MAX_LENGTH), false),
    isBlockedWord: (word) => {
      const folded = fold(word);
      return folded.length > 0 && blockedCandidate(folded);
    },
  };
}
