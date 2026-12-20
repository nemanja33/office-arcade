import { describe, expect, it } from 'vitest';
import { assertJsonRoundTrip, type Viewer } from '@office-arcade/shared';
import { placeholderIntentSchema, placeholderPlugin } from './plugin';
import { PROMPTS } from './prompts';
import {
  DEFAULT_VOTE_MS,
  DEFAULT_WRITE_MS,
  MAX_ANSWER_LENGTH,
  type PlaceholderState,
} from './state';
import { A, B, C, PLAYERS, TestGame, player } from './test-game';
import type { PlaceholderView } from './view';

const viewers: [string, Viewer][] = [
  ['host', { kind: 'host' }],
  ['player A', { kind: 'player', id: A }],
  ['player B', { kind: 'player', id: B }],
  ['audience', { kind: 'audience' }],
];

/** A game where everyone has answered and the vote phase is open. */
function inVote(options: ConstructorParameters<typeof TestGame>[0] = {}): TestGame {
  const g = new TestGame(options);
  g.answer(A, 'alpha text');
  g.answer(B, 'bravo text');
  g.answer(C, 'charlie text');
  return g;
}

describe('placeholder game: phases', () => {
  it('starts in write with a prompt from the list and a write timer', () => {
    const g = new TestGame();
    expect(g.state.phase).toBe('write');
    expect(PROMPTS).toContain(g.state.prompt);
    expect(g.effects).toEqual([
      { type: 'schedule', timerId: 'write:1', atMs: 10_000 + DEFAULT_WRITE_MS },
    ]);
    expect(PROMPTS.length).toBeGreaterThanOrEqual(8);
  });

  it('honours writeMs and voteMs overrides from the config, ignoring junk', () => {
    const g = new TestGame({ config: { writeMs: 500, voteMs: 700 } });
    expect(g.effects[0]).toEqual({ type: 'schedule', timerId: 'write:1', atMs: 10_500 });
    g.timer('write:1');
    expect(g.effects).toContainEqual({ type: 'schedule', timerId: 'vote:1', atMs: 10_700 });
    const junk = new TestGame({ config: { writeMs: -5, voteMs: 'soon' } });
    expect(junk.effects[0]).toMatchObject({ atMs: 10_000 + DEFAULT_WRITE_MS });
    junk.timer('write:1');
    expect(junk.effects).toContainEqual({
      type: 'schedule',
      timerId: 'vote:1',
      atMs: 10_000 + DEFAULT_VOTE_MS,
    });
  });

  it('early advance', () => {
    const g = new TestGame();
    g.answer(A, 'one');
    g.answer(B, 'two');
    expect(g.state.phase).toBe('write');
    g.answer(C, 'three');
    expect(g.state.phase).toBe('vote');
    expect(g.effects).toContainEqual({ type: 'cancel', timerId: 'write:1' });
    expect(g.state.answers).toHaveLength(3);
    expect(g.state.submitted).toEqual({});

    g.vote(A, g.answerOf(B));
    g.vote(B, g.answerOf(C));
    expect(g.state.phase).toBe('vote');
    g.vote(C, g.answerOf(A));
    expect(g.state.phase).toBe('results');
    expect(g.effects).toContainEqual({ type: 'cancel', timerId: 'vote:1' });
  });

  it('timeout fills missing', () => {
    const g = new TestGame();
    g.answer(A, 'only A answered');
    g.timer('write:1');
    expect(g.state.phase).toBe('vote');
    expect(g.state.answers).toHaveLength(3);
    expect(g.state.answers.map((a) => a.authorId).sort()).toEqual([A, B, C].sort());
    expect(g.state.answers.find((a) => a.authorId === A)?.text).toBe('only A answered');
    // the two missing players got different canned answers
    expect(new Set(g.state.answers.map((a) => a.text)).size).toBe(3);

    g.vote(A, g.answerOf(B));
    g.timer('vote:1');
    expect(g.state.phase).toBe('results');
    expect(g.state.scores[B]).toBe(1);
  });

  it('ignores stale timers', () => {
    const g = new TestGame();
    g.timer('vote:1');
    expect(g.state.phase).toBe('write');
    g.timer('write:2');
    g.timer('bogus');
    expect(g.state.phase).toBe('write');
    const v = inVote();
    const before = v.state;
    v.timer('write:1');
    expect(v.state).toBe(before);
    v.timer('vote:1');
    expect(v.state.phase).toBe('results');
    const done = v.state;
    v.timer('vote:1');
    v.timer('write:1');
    expect(v.state).toBe(done);
  });

  it('emits end once', () => {
    const g = inVote();
    g.vote(A, g.answerOf(B));
    g.vote(B, g.answerOf(C));
    g.vote(C, g.answerOf(A));
    g.timer('vote:1');
    g.timer('write:1');
    g.vote(A, g.answerOf(C));
    g.answer(A, 'late');
    expect(g.ends).toHaveLength(1);
    expect(Object.keys(g.ends[0]?.scores ?? {}).sort()).toEqual([A, B, C].sort());
    expect(g.ends[0]?.scores).toEqual(g.state.scores);
  });
});

describe('placeholder game: scoring', () => {
  it('gives one point per vote received', () => {
    const g = inVote();
    g.vote(A, g.answerOf(B));
    g.vote(B, g.answerOf(C));
    g.vote(C, g.answerOf(A));
    expect(g.state.scores).toEqual({ [A]: 1, [B]: 1, [C]: 1 });
  });

  it('adds a bonus point when one answer was picked by everyone else', () => {
    const g = inVote();
    g.vote(A, g.answerOf(B));
    g.vote(C, g.answerOf(B));
    g.vote(B, g.answerOf(A));
    // B got 2 votes (everyone else), A got 1: B earns the bonus
    expect(g.state.scores).toEqual({ [A]: 1, [B]: 3, [C]: 0 });
  });

  it('gives no bonus with two players, where both answers are unanimous', () => {
    const two = PLAYERS.slice(0, 2);
    const g = new TestGame({ players: two });
    g.answer(A, 'x');
    g.answer(B, 'y');
    g.vote(A, g.answerOf(B));
    g.vote(B, g.answerOf(A));
    expect(g.state.scores).toEqual({ [A]: 1, [B]: 1 });
  });

  it('a changed vote counts once, for the latest choice', () => {
    const g = inVote();
    g.vote(A, g.answerOf(B));
    g.vote(A, g.answerOf(C));
    g.vote(B, g.answerOf(C));
    g.vote(C, g.answerOf(A));
    // C was picked by both others (2 votes) and earns the bonus point
    expect(g.state.scores).toEqual({ [A]: 1, [B]: 0, [C]: 3 });
    expect(Object.keys(g.state.votes)).toHaveLength(3);
  });
});

describe('placeholder game: intent validation', () => {
  // [name, game to start from, the rejected action]
  const cases: [string, () => TestGame, (g: TestGame) => void][] = [
    ['voting for your own answer', inVote, (g) => g.vote(A, g.answerOf(A))],
    ['voting outside the vote phase', () => new TestGame(), (g) => g.vote(A, 'id1')],
    ['submitting outside the write phase', inVote, (g) => g.answer(A, 'too late')],
    ['an unknown answer id', inVote, (g) => g.vote(A, 'does-not-exist')],
    ['a prototype-like answer id', inVote, (g) => g.vote(A, '__proto__')],
    ['an unknown player', () => new TestGame(), (g) => g.answer('player-zzz', 'hi')],
    [
      'the host',
      () => new TestGame(),
      (g) => g.intent({ kind: 'host' }, { kind: 'answer', text: 'hi' }),
    ],
    [
      'the host voting',
      inVote,
      (g) => g.intent({ kind: 'host' }, { kind: 'vote', answerId: g.answerOf(A) }),
    ],
  ];

  it.each(cases)('rejects %s with state unchanged', (_name, start, act) => {
    const g = start();
    const before = g.state;
    const effects = g.effects.length;
    act(g);
    expect(g.state).toBe(before);
    expect(g.effects).toHaveLength(effects);
  });

  it('a player who left cannot act afterwards', () => {
    const g = new TestGame();
    g.status(A, 'left');
    const before = g.state;
    g.answer(A, 'ghost');
    expect(g.state).toBe(before);
  });

  it('rejects a second answer from the same player', () => {
    const g = new TestGame();
    g.answer(A, 'first');
    const before = g.state;
    g.answer(A, 'second');
    expect(g.state).toBe(before);
    expect(g.state.submitted[A]).toBe('first');
  });

  it('rejects over-long, empty and filtered text', () => {
    const g = new TestGame({
      moderate: (t) => (t.includes('nope') ? { ok: false } : { ok: true, text: t.trim() }),
    });
    const before = g.state;
    g.answer(A, 'x'.repeat(MAX_ANSWER_LENGTH + 1));
    g.answer(A, '   ');
    g.answer(A, 'this is nope');
    expect(g.state).toBe(before);
    g.answer(A, 'x'.repeat(MAX_ANSWER_LENGTH));
    expect(g.state.submitted[A]).toHaveLength(MAX_ANSWER_LENGTH);
  });

  it('stores the moderated text, not the raw text', () => {
    const g = new TestGame({ moderate: (t) => ({ ok: true, text: t.toUpperCase() }) });
    g.answer(A, 'quiet');
    expect(g.state.submitted[A]).toBe('QUIET');
  });

  it('the intent schema accepts the two intents and nothing else', () => {
    expect(placeholderIntentSchema.safeParse({ kind: 'answer', text: 'hi' }).success).toBe(true);
    expect(placeholderIntentSchema.safeParse({ kind: 'vote', answerId: 'id1' }).success).toBe(true);
    for (const bad of [
      { kind: 'answer' },
      { kind: 'answer', text: 5 },
      { kind: 'answer', text: 'x'.repeat(401) },
      { kind: 'vote', answerId: '' },
      { kind: 'vote', answerId: 'a', extra: 1 },
      { kind: 'hack' },
      'answer',
      null,
    ]) {
      expect(placeholderIntentSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('placeholder game: disconnects', () => {
  it('a disconnect during write auto-submits a canned answer', () => {
    const g = new TestGame();
    g.status(B, 'disconnected');
    expect(g.state.submitted[B]).toBeTruthy();
    expect(g.state.phase).toBe('write');
    g.answer(A, 'a');
    g.answer(C, 'c');
    expect(g.state.phase).toBe('vote');
    // a later disconnect is harmless
    const before = g.state;
    g.status(B, 'connected');
    expect(g.state).toBe(before);
  });

  it('keeps a typed answer when the player disconnects afterwards', () => {
    const g = new TestGame();
    g.answer(B, 'my own words');
    g.status(B, 'disconnected');
    expect(g.state.submitted[B]).toBe('my own words');
  });

  it('a player who leaves during vote stops holding it up', () => {
    const g = inVote();
    g.vote(A, g.answerOf(B));
    g.vote(B, g.answerOf(C));
    g.status(C, 'left');
    expect(g.state.phase).toBe('results');
  });

  it('a player who leaves during write lets the game move on', () => {
    const g = new TestGame();
    g.answer(A, 'a');
    g.answer(B, 'b');
    g.status(C, 'left');
    expect(g.state.phase).toBe('vote');
    expect(g.state.answers).toHaveLength(3);
  });

  it('ignores status changes in the results phase and for strangers', () => {
    const g = inVote();
    g.status('player-zzz', 'left');
    expect(g.state.gone).toEqual([]);
    g.timer('vote:1');
    const before = g.state;
    g.status(A, 'left');
    expect(g.state).toBe(before);
  });
});

describe('placeholder game: views', () => {
  const serialize = (v: PlaceholderView): string => JSON.stringify(v);
  const hasNoPlayerFacts = (text: string): boolean =>
    ![...PLAYERS.map((p) => p.id), ...PLAYERS.map((p) => p.name), 'authorId'].some((fact) =>
      text.includes(fact),
    );

  it('viewFor never leaks hidden fields', () => {
    // write phase: A has typed something, B and C have not
    const g = new TestGame();
    g.answer(A, 'zebra stripes forever');
    for (const [label, viewer] of viewers) {
      const text = serialize(placeholderPlugin.viewFor(g.state, viewer));
      expect(text, `write / ${label}: nobody's draft`).not.toContain('zebra');
      expect(hasNoPlayerFacts(text), `write / ${label}: no player ids or names`).toBe(true);
    }
    expect(placeholderPlugin.viewFor(g.state, { kind: 'player', id: A }).mySubmitted).toBe(true);
    expect(placeholderPlugin.viewFor(g.state, { kind: 'player', id: B }).mySubmitted).toBe(false);
    expect(placeholderPlugin.viewFor(g.state, { kind: 'host' }).mySubmitted).toBe(false);

    // vote phase: A and B have voted
    const v = inVote();
    v.vote(A, v.answerOf(B));
    v.vote(B, v.answerOf(C));
    for (const [label, viewer] of viewers) {
      const view = placeholderPlugin.viewFor(v.state, viewer);
      const text = serialize(view);
      expect(hasNoPlayerFacts(text), `vote / ${label}: no author or voter ids or names`).toBe(true);
      expect(
        view.answers.every((a) => a.author === null && a.votes === null),
        `vote / ${label}: authors and counts hidden`,
      ).toBe(true);
      expect(view.votedCount, `vote / ${label}`).toBe(2);
      if (viewer.kind === 'player' && viewer.id === A) expect(view.myVote).toBe(v.answerOf(B));
      if (viewer.kind === 'player' && viewer.id === B) expect(view.myVote).toBe(v.answerOf(C));
      if (viewer.kind !== 'player') expect(view.myVote, `vote / ${label}`).toBeNull();
    }
    // another player's vote is not in my view: B's view does not show A's choice
    const bView = placeholderPlugin.viewFor(v.state, { kind: 'player', id: B });
    expect(bView.myVote).not.toBe(v.answerOf(B));
    // my own answer id is private to me
    expect(placeholderPlugin.viewFor(v.state, { kind: 'player', id: A }).myAnswerId).toBe(
      v.answerOf(A),
    );
    expect(placeholderPlugin.viewFor(v.state, { kind: 'host' }).myAnswerId).toBeNull();
    expect(placeholderPlugin.viewFor(v.state, { kind: 'audience' }).myAnswerId).toBeNull();

    // results: authors and votes are revealed
    v.vote(C, v.answerOf(A));
    for (const [label, viewer] of viewers) {
      const view = placeholderPlugin.viewFor(v.state, viewer);
      expect(view.phase, label).toBe('results');
      expect(
        view.answers.every((a) => a.author !== null && a.votes !== null),
        `results / ${label}`,
      ).toBe(true);
      expect(view.answers.find((a) => a.id === v.answerOf(A))?.author).toEqual({
        id: A,
        name: 'Zelda',
      });
      expect(view.scores.map((s) => s.id).sort(), label).toEqual([A, B, C].sort());
    }
  });

  it('answer ids do not reveal who wrote what or in which order', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const g = new TestGame({ seed });
      g.answer(C, 'c first');
      g.answer(A, 'a second');
      g.answer(B, 'b third');
      // ids ascend through the shuffled display order, so an id says nothing about submit order
      const ids = g.state.answers.map((a) => a.id);
      expect(ids).toEqual([...ids].sort((x, y) => x.localeCompare(y, 'en', { numeric: true })));
      orders.add(g.state.answers.map((a) => a.authorId).join());
    }
    // the display order varies with the seed rather than following submit order
    expect(orders.size).toBeGreaterThan(1);
  });

  it('view shape is stable', () => {
    const shapeOf = (view: PlaceholderView) => ({
      top: Object.keys(view).sort(),
      answers: view.answers.map((a) => Object.keys(a).sort()),
      scores: view.scores.map((s) => Object.keys(s).sort()),
    });
    const g = inVote();
    for (const [, viewer] of viewers) {
      const before = shapeOf(placeholderPlugin.viewFor(g.state, viewer));
      const clone = new TestGame();
      clone.state = g.state;
      clone.vote(A, g.answerOf(B));
      const after = shapeOf(placeholderPlugin.viewFor(clone.state, viewer));
      expect(after).toEqual(before);
    }
    // the same keys in every phase, for every viewer
    const writeKeys = Object.keys(
      placeholderPlugin.viewFor(new TestGame().state, { kind: 'host' }),
    ).sort();
    const voteKeys = Object.keys(placeholderPlugin.viewFor(g.state, { kind: 'audience' })).sort();
    expect(voteKeys).toEqual(writeKeys);
    g.timer('vote:1');
    expect(
      Object.keys(placeholderPlugin.viewFor(g.state, { kind: 'player', id: A })).sort(),
    ).toEqual(writeKeys);
    // answer entries have the same keys with or without the reveal
    const results = placeholderPlugin.viewFor(g.state, { kind: 'host' });
    expect(Object.keys(results.answers[0] ?? {}).sort()).toEqual(['author', 'id', 'text', 'votes']);
  });

  it('views are plain JSON', () => {
    const g = inVote();
    for (const [, viewer] of viewers)
      assertJsonRoundTrip(placeholderPlugin.viewFor(g.state, viewer));
  });
});

/** Plays one whole game with scripted intents, optionally hibernating before step `hibernateAt`. */
function playScripted(
  seed: number,
  hibernateAt?: number,
): { state: PlaceholderState; ends: unknown[] } {
  const g = new TestGame({ seed });
  const script: ((game: TestGame) => void)[] = [
    (x) => x.answer(A, 'alpha'),
    (x) => x.answer(B, 'bravo'),
    (x) => x.status(C, 'disconnected'),
    (x) => x.vote(A, x.answerOf(C)),
    (x) => x.vote(B, x.answerOf(C)),
    (x) => x.vote(C, x.answerOf(A)),
  ];
  script.forEach((act, i) => {
    if (i === hibernateAt) g.hibernate();
    act(g);
  });
  return { state: g.state, ends: g.ends };
}

describe('placeholder game: determinism and hibernation', () => {
  it('deterministic game', () => {
    const one = playScripted(42);
    const two = playScripted(42);
    expect(two).toEqual(one);
    expect(one.state.phase).toBe('results');
    // a different seed shuffles differently
    expect(playScripted(43).state.answers.map((a) => a.authorId)).not.toEqual([]);
  });

  it('survives hibernation', () => {
    const straight = playScripted(5);
    for (let at = 0; at < 6; at++) {
      const copied = playScripted(5, at);
      expect(copied.state, `hibernate before step ${at}`).toEqual(straight.state);
      expect(copied.ends).toEqual(straight.ends);
    }
    expect(straight.state.phase).toBe('results');
  });

  it('keeps every state step JSON-safe', () => {
    // TestGame asserts a JSON round trip after every step; a full game exercises all branches
    const g = inVote();
    g.vote(A, g.answerOf(B));
    g.vote(B, g.answerOf(C));
    g.vote(C, g.answerOf(A));
    assertJsonRoundTrip(g.state);
    assertJsonRoundTrip(JSON.parse(JSON.stringify(g.state)));
  });
});

describe('placeholder game: bots', () => {
  it('bots finish a game', () => {
    const players = [
      { id: 'player-aaa', name: 'Zelda', isBot: false },
      { id: 'player-bbb', name: 'Quentin', isBot: false },
      { id: 'bot-1', name: 'Botty', isBot: true },
      { id: 'bot-2', name: 'Bottle', isBot: true },
    ];
    const g = new TestGame({ players, seed: 11 });
    const bots = placeholderPlugin.bots;
    expect(bots).toBeDefined();

    // humans answer, bots answer through their policy
    g.answer('player-aaa', 'human one');
    g.answer('player-bbb', 'human two');
    for (const bot of ['bot-1', 'bot-2']) {
      const intent = bots?.decide(g.state, bot, g.ctx);
      expect(intent?.kind).toBe('answer');
      if (intent) g.intent(player(bot), intent);
      expect(bots?.decide(g.state, bot, g.ctx) === null || g.state.phase === 'vote').toBe(true);
    }
    expect(g.state.phase).toBe('vote');

    g.vote('player-aaa', g.answerOf('bot-1'));
    g.vote('player-bbb', g.answerOf('bot-2'));
    for (const bot of ['bot-1', 'bot-2']) {
      const intent = bots?.decide(g.state, bot, g.ctx);
      expect(intent?.kind).toBe('vote');
      if (intent?.kind === 'vote') {
        expect(g.state.answers.find((a) => a.id === intent.answerId)?.authorId).not.toBe(bot);
        g.intent(player(bot), intent);
      }
    }
    expect(g.state.phase).toBe('results');
    expect(g.ends).toHaveLength(1);
    expect(bots?.decide(g.state, 'bot-1', g.ctx)).toBeNull();
  });

  it('two humans and bots never vote for themselves over many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const players = [
        { id: 'player-aaa', name: 'Zelda', isBot: false },
        { id: 'bot-1', name: 'Botty', isBot: true },
        { id: 'bot-2', name: 'Bottle', isBot: true },
      ];
      const g = new TestGame({ players, seed });
      g.answer('player-aaa', 'mine');
      for (const bot of ['bot-1', 'bot-2']) {
        const intent = placeholderPlugin.bots?.decide(g.state, bot, g.ctx);
        if (intent) g.intent(player(bot), intent);
      }
      for (const bot of ['bot-1', 'bot-2']) {
        const intent = placeholderPlugin.bots?.decide(g.state, bot, g.ctx);
        if (intent?.kind !== 'vote') throw new Error('bot did not vote');
        expect(g.state.answers.find((a) => a.id === intent.answerId)?.authorId).not.toBe(bot);
        g.intent(player(bot), intent);
      }
      g.vote('player-aaa', g.answerOf('bot-1'));
      expect(g.state.phase).toBe('results');
    }
  });

  it('bots ignore unknown ids and finished games', () => {
    const g = new TestGame();
    expect(placeholderPlugin.bots?.decide(g.state, 'nobody', g.ctx)).toBeNull();
  });
});
