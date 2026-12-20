import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  GAME_MANIFESTS,
  PROTOCOL_VERSION,
  defineGamePlugin,
  eraseGamePlugin,
  type ClientMessage,
  type ServerMessage,
} from '@office-arcade/shared';
import { createGameRegistry } from '../games/registry';
import { BOT_NAMES, addBots, botsNeeded, removeBots } from './bots';
import type { LogEntry } from './room-env';
import { createInitialState } from './room-state';
import { TestSession } from './test-session';

const v = PROTOCOL_VERSION;
const answer = (text: string): ClientMessage => ({
  v,
  t: 'game',
  intent: { kind: 'answer', text },
});

function withHumans(count: number, overrides: ConstructorParameters<typeof TestSession>[0] = {}) {
  const s = new TestSession(overrides);
  s.joinHost('host');
  const humans = Array.from({ length: count }, (_, i) =>
    s.joinPlayer(`conn-${i}`, `Human${String.fromCharCode(65 + i)}`),
  );
  s.send('host', { v, t: 'select_game', gameId: 'placeholder' });
  return { s, humans };
}

const players = (s: TestSession) => s.state.players;

describe('bots', () => {
  it('fill to minimum', () => {
    // 2 humans, min 2: no bots
    const two = withHumans(2);
    two.s.send('host', { v, t: 'start_game' });
    expect(two.s.state.phase).toBe('playing');
    expect(players(two.s).filter((p) => p.isBot)).toHaveLength(0);

    // 1 human: one bot joins to reach the minimum
    const one = withHumans(1);
    one.s.send('host', { v, t: 'start_game' });
    expect(one.s.state.phase).toBe('playing');
    const bots = players(one.s).filter((p) => p.isBot);
    expect(bots).toHaveLength(1);
    expect(bots[0]).toMatchObject({ connected: true, token: '', score: 0 });
    expect(BOT_NAMES).toContain(bots[0]?.name);

    // 0 humans: rejected
    const none = withHumans(0);
    none.s.send('host', { v, t: 'start_game' });
    expect(none.s.errorCode('host')).toBe('INVALID');
  });

  it('bots are listed as bots and have no connection or token in any message', () => {
    const { s, humans } = withHumans(1);
    s.send('host', { v, t: 'start_game' });
    const m = s.last(humans[0]?.id ?? '');
    expect(m?.t === 'state' && m.room.players.map((p) => p.isBot)).toEqual([false, true]);
    expect(
      s.state.connections.some(
        (c) =>
          c.identity.kind === 'player' &&
          players(s).find((p) => p.id === (c.identity as { id: string }).id)?.isBot,
      ),
    ).toBe(false);
    for (const send of s.sent) expect(JSON.stringify(send.msg)).not.toContain('"token":""');
  });

  it('a bot token can never be used to join', () => {
    const { s } = withHumans(1);
    s.send('host', { v, t: 'start_game' });
    s.open('x');
    s.send('x', { v, t: 'join', role: 'player', token: '' });
    expect(s.errorCode('x')).toBeDefined();
    expect(s.identities.get('x')).toBeNull();
  });

  it('bot cap', () => {
    const env = new TestSession().env;
    const base = createInitialState('ABCD', 'tok');
    expect(botsNeeded(1, 2, 8)).toBe(1);
    expect(botsNeeded(0, 3, 12)).toBe(3);
    expect(botsNeeded(5, 2, 8)).toBe(0);
    expect(botsNeeded(1, 20, 8)).toBe(7);
    expect(botsNeeded(9, 2, 8)).toBe(0);
    expect(addBots(base, env, 3).players).toHaveLength(3);
    expect(new Set(addBots(base, env, 12).players.map((p) => p.name)).size).toBe(12);
    // asking for more than there are names gives every name once, no duplicates
    expect(addBots(base, env, 40).players).toHaveLength(BOT_NAMES.length);
    expect(addBots(base, env, 0)).toBe(base);

    // through the room: a game never ends up with more players than the manifest maximum
    const { s } = withHumans(8);
    s.send('host', { v, t: 'start_game' });
    expect(players(s)).toHaveLength(8);
    const nine = withHumans(9);
    nine.s.send('host', { v, t: 'start_game' });
    expect(nine.s.errorCode('host')).toBe('INVALID');
  });

  it('bots leave with the game', () => {
    const { s, humans } = withHumans(1);
    s.send('host', { v, t: 'start_game' });
    s.send('host', { v, t: 'end_game' });
    expect(s.state.phase).toBe('results');
    expect(players(s).some((p) => p.isBot)).toBe(true);
    s.send('host', { v, t: 'back_to_lobby' });
    expect(s.state.phase).toBe('lobby');
    expect(players(s)).toHaveLength(1);
    expect(players(s)[0]?.id).toBe(humans[0]?.playerId);
    const m = s.last('host');
    expect(m?.t === 'state' && m.room.players).toHaveLength(1);
    // a second game gets fresh bots
    s.send('host', { v, t: 'start_game' });
    expect(players(s).filter((p) => p.isBot)).toHaveLength(1);
    expect(removeBots(createInitialState('ABCD', 't'))).toEqual(createInitialState('ABCD', 't'));
  });

  it('bots drive game', () => {
    const { s, humans } = withHumans(1);
    s.send('host', { v, t: 'start_game' });
    // the bot already answered when the game started
    const game = () =>
      s.state.game?.state as {
        phase: string;
        submitted: Record<string, string>;
        answers: { id: string; authorId: string }[];
      };
    const bot = players(s).find((p) => p.isBot);
    expect(Object.keys(game().submitted)).toEqual([bot?.id]);
    expect(game().phase).toBe('write');

    // one human intent moves the game to vote; the bot votes straight away
    const human = humans[0];
    if (!human || !bot) throw new Error('setup');
    s.send(human.id, answer('my answer'));
    expect(game().phase).toBe('vote');
    const humansAnswer = game().answers.find((a) => a.authorId === bot.id);
    // human votes for the bot's answer (the only legal one) and the game finishes
    s.send(human.id, { v, t: 'game', intent: { kind: 'vote', answerId: humansAnswer?.id } });
    expect(s.state.phase).toBe('results');
    expect(s.state.game).toBeNull();
    // the bot never voted for itself: its own answer got only the human's vote
    expect(players(s).find((p) => p.id === human.playerId)?.score).toBe(1);
    expect(players(s).find((p) => p.id === bot.id)?.score).toBe(1);
  });

  it('bot loop is bounded', () => {
    const logs: LogEntry[] = [];
    const plugin = defineGamePlugin<{ n: number }, { kind: 'poke' }, { n: number }>({
      manifest: GAME_MANIFESTS[0],
      intentSchema: z.object({ kind: z.literal('poke') }),
      init: () => ({ state: { n: 0 }, effects: [] }),
      onIntent: (state) => ({ state: { n: state.n + 1 }, effects: [] }),
      onTimer: (state) => ({ state, effects: [] }),
      viewFor: (state) => ({ n: state.n }),
      // a faulty policy: always has something to do
      bots: { decide: () => ({ kind: 'poke' }) },
    });
    const s = new TestSession({
      registry: createGameRegistry([eraseGamePlugin(plugin)]),
      log: (e) => logs.push(e),
    });
    s.joinHost('host');
    s.joinPlayer('c0', 'Human A');
    s.send('host', { v, t: 'select_game', gameId: 'placeholder' });
    s.send('host', { v, t: 'start_game' });
    expect(s.state.phase).toBe('playing');
    // cap = manifest max (8) * 4 actions
    expect((s.state.game?.state as { n: number }).n).toBe(32);
    expect(logs.filter((l) => l.event === 'bots.loop_capped')).toHaveLength(1);
    expect(logs[0]).toMatchObject({ level: 'warn', gameId: 'placeholder', count: 32 });
  });

  it('a bot policy that throws or proposes an invalid intent is contained', () => {
    const logs: LogEntry[] = [];
    let mode: 'throw' | 'invalid' = 'throw';
    const plugin = defineGamePlugin<{ n: number }, { kind: 'poke' }, { n: number }>({
      manifest: GAME_MANIFESTS[0],
      intentSchema: z.object({ kind: z.literal('poke') }),
      init: () => ({ state: { n: 0 }, effects: [] }),
      onIntent: (state) => ({ state: { n: state.n + 1 }, effects: [] }),
      onTimer: (state) => ({ state, effects: [] }),
      viewFor: (state) => ({ n: state.n }),
      bots: {
        decide: () => {
          if (mode === 'throw') throw new Error('bot boom');
          return { kind: 'wrong' } as never;
        },
      },
    });
    for (mode of ['throw', 'invalid'] as const) {
      const s = new TestSession({
        registry: createGameRegistry([eraseGamePlugin(plugin)]),
        log: (e) => logs.push(e),
      });
      s.joinHost('host');
      s.joinPlayer('c0', 'Human A');
      s.send('host', { v, t: 'select_game', gameId: 'placeholder' });
      s.send('host', { v, t: 'start_game' });
      expect(s.state.phase).toBe('playing');
      expect((s.state.game?.state as { n: number }).n).toBe(0);
    }
    expect(logs.some((l) => l.event === 'game.bot_failed')).toBe(true);
  });

  it('plugins without a bot policy need real players', () => {
    const plugin = defineGamePlugin<{ n: number }, { kind: 'poke' }, { n: number }>({
      manifest: GAME_MANIFESTS[0],
      intentSchema: z.object({ kind: z.literal('poke') }),
      init: () => ({ state: { n: 0 }, effects: [] }),
      onIntent: (state) => ({ state, effects: [] }),
      onTimer: (state) => ({ state, effects: [] }),
      viewFor: (state) => ({ n: state.n }),
    });
    const s = new TestSession({ registry: createGameRegistry([eraseGamePlugin(plugin)]) });
    s.joinHost('host');
    s.joinPlayer('c0', 'Human A');
    s.send('host', { v, t: 'select_game', gameId: 'placeholder' });
    s.send('host', { v, t: 'start_game' });
    expect(s.errorCode('host')).toBe('INVALID');
    s.joinPlayer('c1', 'Human B');
    s.send('host', { v, t: 'start_game' });
    expect(s.state.phase).toBe('playing');
    expect(players(s).some((p) => p.isBot)).toBe(false);
  });

  it('game views do not mark bots', () => {
    const { s, humans } = withHumans(1);
    s.send('host', { v, t: 'start_game' });
    const human = humans[0];
    if (!human) throw new Error('setup');
    s.send(human.id, answer('mine'));
    const gameViews: unknown[] = [];
    for (const send of s.sent) {
      const msg: ServerMessage = send.msg;
      if (msg.t === 'state' && msg.game) gameViews.push(msg.game.view);
    }
    expect(gameViews.length).toBeGreaterThan(0);
    for (const view of gameViews) {
      const text = JSON.stringify(view);
      expect(text).not.toMatch(/isBot|"bot"|Bot /);
    }
  });
});
