import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import {
  assertJsonRoundTrip,
  defineGamePlugin,
  eraseGamePlugin,
  type AnyGamePlugin,
  type Ctx,
  type GameManifest,
  type Step,
  type Viewer,
} from '../index';

// Types and a minimal stub only (no real rules): proves GamePlugin can express Reply All
// from docs/games/reply-all.md without further interface changes.

const manifest = {
  id: 'reply-all',
  title: 'Reply All',
  blurb: 'Caption duel',
  players: { min: 3, max: 12 },
  tick: false,
  needsText: true,
  theme: {
    bg: '#000',
    surface: '#111',
    ink: '#fff',
    accent: '#f00',
    accent2: '#0f0',
    fontDisplay: 'serif',
  },
} as const satisfies GameManifest;

interface Answer {
  id: string;
  authorId: string;
  text: string;
  hidden: boolean;
}
interface State {
  phase: 'write' | 'duel' | 'reveal' | 'done';
  prompts: Record<string, string[]>; // playerId -> that player's private prompts
  answers: Answer[];
  votes: Record<string, string>; // voterId -> answerId, secret until the duel closes
  scores: Record<string, number>;
}

const IntentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('answer'),
    promptIndex: z.number().int().min(0).max(1),
    text: z.string().max(120),
  }),
  z.object({ kind: z.literal('vote'), answerId: z.string() }),
  z.object({ kind: z.literal('hide_answer'), answerId: z.string() }),
]);
type Intent = z.infer<typeof IntentSchema>;

type View =
  | { phase: 'write'; myPrompts: string[]; submitted: number }
  | { phase: 'duel'; answers: { id: string; text: string }[]; voted: number }
  | { phase: 'reveal'; answers: { id: string; text: string; author: string; votes: number }[] }
  | { phase: 'spectate'; submitted: number };

const step = (state: State, effects: Step<State>['effects'] = []): Step<State> => ({
  state,
  effects,
});

const plugin = defineGamePlugin<State, Intent, View>({
  manifest,
  intentSchema: IntentSchema,
  init: (ctx) => {
    const prompts = Object.fromEntries(ctx.players.map((p) => [p.id, ['prompt a', 'prompt b']]));
    return step({ phase: 'write', prompts, answers: [], votes: {}, scores: {} }, [
      { type: 'schedule', timerId: 'write-end', atMs: ctx.now + 45_000 },
    ]);
  },
  onIntent: (state, actor, intent, ctx: Ctx) => {
    if (intent.kind === 'hide_answer') {
      // Host-only intent that hides an answer.
      if (actor.kind !== 'host') return step(state);
      const answers = state.answers.map((a) =>
        a.id === intent.answerId ? { ...a, hidden: true } : a,
      );
      return step({ ...state, answers });
    }
    if (actor.kind !== 'player') return step(state);
    if (intent.kind === 'answer') {
      const moderated = ctx.moderate(intent.text);
      if (!moderated.ok) return step(state);
      const answers = [
        ...state.answers,
        { id: ctx.id(), authorId: actor.id, text: moderated.text, hidden: false },
      ];
      return step({ ...state, answers });
    }
    return step({ ...state, votes: { ...state.votes, [actor.id]: intent.answerId } });
  },
  onTimer: (state, timerId, ctx) => {
    if (timerId === 'write-end') {
      return step({ ...state, phase: 'duel' }, [
        { type: 'schedule', timerId: 'duel-end', atMs: ctx.now + 20_000 },
      ]);
    }
    if (timerId === 'duel-end') {
      return step({ ...state, phase: 'done' }, [
        { type: 'cancel', timerId: 'write-end' },
        { type: 'end', scores: state.scores },
      ]);
    }
    return step(state);
  },
  onPlayerStatus: (state, playerId, status, ctx) => {
    // Auto-submit a canned answer when someone disconnects mid-write.
    if (status !== 'disconnected' || state.phase !== 'write') return step(state);
    const canned = { id: ctx.id(), authorId: playerId, text: 'I was typing it...', hidden: false };
    return step({ ...state, answers: [...state.answers, canned] });
  },
  viewFor: (state, viewer: Viewer): View => {
    if (state.phase === 'write') {
      if (viewer.kind === 'player') {
        return {
          phase: 'write',
          myPrompts: state.prompts[viewer.id] ?? [],
          submitted: state.answers.length,
        };
      }
      return { phase: 'spectate', submitted: state.answers.length };
    }
    if (state.phase === 'duel') {
      // Authors and votes stay hidden until the duel closes.
      const answers = state.answers
        .filter((a) => !a.hidden)
        .map((a) => ({ id: a.id, text: a.text }));
      return { phase: 'duel', answers, voted: Object.keys(state.votes).length };
    }
    const answers = state.answers.map((a) => ({
      id: a.id,
      text: a.text,
      author: a.authorId,
      votes: Object.values(state.votes).filter((v) => v === a.id).length,
    }));
    return { phase: 'reveal', answers };
  },
  bots: {
    decide: (state, botId) => {
      const first = state.answers.find((a) => a.authorId !== botId);
      return state.phase === 'duel' && first ? { kind: 'vote', answerId: first.id } : null;
    },
  },
});

const ctx: Ctx = {
  now: 1000,
  rng: {
    next: () => 0.5,
    int: () => 0,
    pick: (items) => items[0] as never,
    shuffle: (items) => [...items],
    state: () => 1,
  },
  id: (() => {
    let n = 0;
    return () => `id${++n}`;
  })(),
  players: [
    { id: 'p1', name: 'Ana', isBot: false },
    { id: 'p2', name: 'Bo', isBot: false },
    { id: 'p3', name: 'Cy', isBot: true },
  ],
  moderate: (text) => (text.includes('badword') ? { ok: false } : { ok: true, text: text.trim() }),
};

describe('reply-all fit', () => {
  it('compiles against GamePlugin and erases into a registry type', () => {
    const erased: AnyGamePlugin = eraseGamePlugin(plugin);
    expect(erased.manifest.id).toBe('reply-all');
    expectTypeOf(plugin.viewFor).returns.toEqualTypeOf<View>();
  });

  it('schedules write and duel timers and ends with scores', () => {
    const init = plugin.init(ctx);
    expect(init.effects).toEqual([{ type: 'schedule', timerId: 'write-end', atMs: 46_000 }]);
    const duel = plugin.onTimer(init.state, 'write-end', ctx);
    expect(duel.effects[0]).toMatchObject({ type: 'schedule', timerId: 'duel-end' });
    const end = plugin.onTimer(duel.state, 'duel-end', ctx);
    expect(end.effects).toContainEqual({ type: 'end', scores: {} });
  });

  it('gives each player private prompts and the audience none', () => {
    const { state } = plugin.init(ctx);
    expect(plugin.viewFor(state, { kind: 'player', id: 'p1' })).toMatchObject({
      myPrompts: ['prompt a', 'prompt b'],
    });
    expect(JSON.stringify(plugin.viewFor(state, { kind: 'audience' }))).not.toContain('prompt a');
  });

  it('moderates answers and keeps host-only hiding host-only', () => {
    const { state } = plugin.init(ctx);
    const ok = plugin.onIntent(
      state,
      { kind: 'player', id: 'p1' },
      { kind: 'answer', promptIndex: 0, text: ' hi ' },
      ctx,
    );
    expect(ok.state.answers[0]?.text).toBe('hi');
    const blocked = plugin.onIntent(
      state,
      { kind: 'player', id: 'p1' },
      { kind: 'answer', promptIndex: 0, text: 'badword' },
      ctx,
    );
    expect(blocked.state.answers).toHaveLength(0);
    const id = ok.state.answers[0]?.id ?? '';
    const byPlayer = plugin.onIntent(
      ok.state,
      { kind: 'player', id: 'p2' },
      { kind: 'hide_answer', answerId: id },
      ctx,
    );
    expect(byPlayer.state.answers[0]?.hidden).toBe(false);
    const byHost = plugin.onIntent(
      ok.state,
      { kind: 'host' },
      { kind: 'hide_answer', answerId: id },
      ctx,
    );
    expect(byHost.state.answers[0]?.hidden).toBe(true);
  });

  it('auto-submits when a player disconnects mid-write and keeps state JSON-safe', () => {
    const { state } = plugin.init(ctx);
    const next = plugin.onPlayerStatus?.(state, 'p2', 'disconnected', ctx);
    expect(next?.state.answers[0]?.authorId).toBe('p2');
    assertJsonRoundTrip(next?.state);
  });

  it('keeps authors hidden in the duel view and lets bots vote', () => {
    const { state } = plugin.init(ctx);
    const withAnswer = plugin.onIntent(
      state,
      { kind: 'player', id: 'p1' },
      { kind: 'answer', promptIndex: 0, text: 'x' },
      ctx,
    ).state;
    const duel = plugin.onTimer(withAnswer, 'write-end', ctx).state;
    expect(JSON.stringify(plugin.viewFor(duel, { kind: 'player', id: 'p2' }))).not.toContain(
      '"author"',
    );
    expect(plugin.bots?.decide(duel, 'p3', ctx)).toMatchObject({ kind: 'vote' });
    expect(plugin.intentSchema.safeParse({ kind: 'vote', answerId: 7 }).success).toBe(false);
  });
});
