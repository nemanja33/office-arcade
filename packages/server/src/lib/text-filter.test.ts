import { describe, expect, it } from 'vitest';
import { NAME_MAX_LENGTH, TEXT_MAX_LENGTH } from '@office-arcade/shared';
import { createTextFilter } from './text-filter';
import { BLOCKED_ENTRIES, RESERVED_NAMES } from './text-filter-words';

// Tests use harmless invented words ("zork", "plugh") injected through extraBlocked, never real slurs.
const filter = createTextFilter({
  extraBlocked: [
    'zork',
    { word: 'plugh', tier: 'strong', match: 'root' },
    { word: 'meh', tier: 'mild', match: 'whole' },
  ],
});

describe('text filter', () => {
  it('names', () => {
    const f = createTextFilter();
    expect(f.checkName('')).toEqual({ ok: false, reason: 'EMPTY' });
    expect(f.checkName('   \u200B ')).toEqual({ ok: false, reason: 'EMPTY' });
    expect(f.checkName('a'.repeat(NAME_MAX_LENGTH + 1))).toEqual({ ok: false, reason: 'TOO_LONG' });
    for (const name of [
      'host',
      'HOST',
      'Host',
      'H0st',
      'adm1n',
      'ADMIN',
      'Moderator',
      'm0derator',
      'System',
      'SERVER',
      'Office Arcade',
      'office  arcade',
      'O.ffice Arcade',
      'hooost',
    ]) {
      expect(f.checkName(name), name).toEqual({ ok: false, reason: 'RESERVED' });
    }
    for (const name of ['Dana', 'Zoë', 'Ng', 'Ann-Marie', '李雷', 'Player 1']) {
      expect(f.checkName(name), name).toMatchObject({ ok: true });
    }
    expect(f.checkName('  Dana   Lee ')).toEqual({ ok: true, text: 'Dana Lee' });
  });

  it('every reserved name is rejected', () => {
    const f = createTextFilter();
    for (const name of RESERVED_NAMES) expect(f.checkName(name).ok, name).toBe(false);
  });

  it('evasion', () => {
    for (const text of [
      'zork',
      'ZORK',
      'Zork',
      'z o r k',
      'z.o.r.k',
      'zooork',
      'z0rk',
      'Z0RK',
      '2 o r k'.replace('2', 'z'),
      'what a zork',
      'zoorrkk',
      'xx z o r k yy',
    ]) {
      expect(filter.checkText(text), text).toEqual({ ok: false, reason: 'BLOCKED' });
    }
    // root entries match inside longer words
    expect(filter.checkText('superplughman')).toEqual({ ok: false, reason: 'BLOCKED' });
    // the stored text stays as typed, only the comparison form changes
    expect(createTextFilter().checkText('Tr0ub4dor & 3')).toEqual({
      ok: true,
      text: 'Tr0ub4dor & 3',
    });
  });

  it('no scunthorpe problem', () => {
    const f = createTextFilter();
    for (const name of [
      'Scunthorpe',
      'Assassin',
      'Cockburn',
      'Dickinson',
      'Classic',
      'Analyst',
      'Shiitake',
      'Fagan',
      'Spice',
      'Hancock',
      'Bassist',
      'Therapist',
      'Pennington',
    ]) {
      expect(f.checkText(name), name).toMatchObject({ ok: true });
    }
  });

  it('has no false positives for short whole-word entries inside normal sentences', () => {
    const f = createTextFilter();
    expect(f.checkText('I have to pass the class as an assistant')).toMatchObject({ ok: true });
  });

  it('family friendly setting', () => {
    const strict = createTextFilter({
      extraBlocked: [
        { word: 'meh', tier: 'mild' },
        { word: 'xyzzy', tier: 'strong' },
      ],
    });
    const relaxed = createTextFilter({
      familyFriendly: false,
      extraBlocked: [
        { word: 'meh', tier: 'mild' },
        { word: 'xyzzy', tier: 'strong' },
      ],
    });
    expect(strict.checkText('well meh')).toEqual({ ok: false, reason: 'BLOCKED' });
    expect(relaxed.checkText('well meh')).toMatchObject({ ok: true });
    expect(strict.checkText('xyzzy')).toEqual({ ok: false, reason: 'BLOCKED' });
    expect(relaxed.checkText('xyzzy')).toEqual({ ok: false, reason: 'BLOCKED' });
    // reserved names stay reserved when relaxed
    expect(relaxed.checkName('admin')).toEqual({ ok: false, reason: 'RESERVED' });
  });

  it('built-in list: mild entries relax, strong entries and slurs do not', () => {
    const mild = BLOCKED_ENTRIES.find((e) => e.tier === 'mild');
    const strong = BLOCKED_ENTRIES.find((e) => e.tier === 'strong');
    expect(mild && strong).toBeTruthy();
    const strict = createTextFilter();
    const relaxed = createTextFilter({ familyFriendly: false });
    expect(strict.isBlockedWord(mild?.word ?? '')).toBe(true);
    expect(relaxed.isBlockedWord(mild?.word ?? '')).toBe(false);
    expect(strict.isBlockedWord(strong?.word ?? '')).toBe(true);
    expect(relaxed.isBlockedWord(strong?.word ?? '')).toBe(true);
  });

  it('checkText enforces maxLength and returns normalized text', () => {
    const f = createTextFilter();
    expect(f.checkText('  hello   world  ')).toEqual({ ok: true, text: 'hello world' });
    expect(f.checkText('abcdef', { maxLength: 5 })).toEqual({ ok: false, reason: 'TOO_LONG' });
    expect(f.checkText('abcde', { maxLength: 5 })).toMatchObject({ ok: true });
    expect(f.checkText('a'.repeat(TEXT_MAX_LENGTH + 1), { maxLength: 10_000 })).toEqual({
      ok: false,
      reason: 'TOO_LONG',
    });
    expect(f.checkText('')).toEqual({ ok: false, reason: 'EMPTY' });
    expect(f.checkText('😀😀😀', { maxLength: 3 })).toMatchObject({ ok: true });
  });

  it('isBlockedWord checks one word', () => {
    expect(filter.isBlockedWord('Z0rk')).toBe(true);
    expect(filter.isBlockedWord('zorkmid')).toBe(false);
    expect(filter.isBlockedWord('')).toBe(false);
    expect(filter.isBlockedWord('???')).toBe(false);
  });

  it('filters are independent', () => {
    const a = createTextFilter({ extraBlocked: ['qwertyu'] });
    const b = createTextFilter();
    expect(a.checkText('qwertyu').ok).toBe(false);
    expect(b.checkText('qwertyu').ok).toBe(true);
    expect(createTextFilter().checkText('qwertyu').ok).toBe(true);
  });

  it('built-in list blocks representative strong and mild terms without the tests quoting them', () => {
    const f = createTextFilter();
    for (const entry of BLOCKED_ENTRIES) {
      expect(f.isBlockedWord(entry.word), 'list entry blocks itself').toBe(true);
    }
    expect(BLOCKED_ENTRIES.length).toBeGreaterThan(20);
    expect(BLOCKED_ENTRIES.length).toBeLessThan(120);
  });
});
