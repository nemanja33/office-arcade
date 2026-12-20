import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  GAME_MANIFESTS,
  PROTOCOL_VERSION,
  assertJsonRoundTrip,
  defineGamePlugin,
  eraseGamePlugin,
  type ClientMessage,
  type ServerMessage,
} from '@office-arcade/shared';
import { placeholderPlugin } from '../../../../games/placeholder/server/index';
import type { PlaceholderState } from '../../../../games/placeholder/server/state';
import type { PlaceholderView } from '../../../../games/placeholder/server/view';
import { createGameRegistry } from '../games/registry';
import { MAX_PLUGIN_FAILURES } from './game-runner';
import type { LogEntry } from './room-env';
import { TestSession } from './test-session';

const v = PROTOCOL_VERSION;

const answer = (text: string): ClientMessage => ({
  v,
  t: 'game',
  intent: { kind: 'answer', text },
});
const voteFor = (answerId: string): ClientMessage => ({
  v,
  t: 'game',
  intent: { kind: 'vote', answerId },
});

/** Host plus three players in the lobby with `placeholder` selected, not yet started. */
function lobby(overrides: ConstructorParameters<typeof TestSession>[0] = {}) {
  const s = new TestSession(overrides);
  s.joinHost('host');
  const a = s.joinPlayer('conn-a', 'Zelda');
  const b = s.joinPlayer('conn-b', 'Quentin');
  const c = s.joinPlayer('conn-c', 'Ottilie');
  s.send('host', { v, t: 'select_game', gameId: 'placeholder' });
  return { s, a, b, c };
}

function started() {
  const ctx = lobby();
  ctx.s.send('host', { v, t: 'start_game' });
  return ctx;
}

const gameState = (s: TestSession): PlaceholderState => {
  if (s.state.game === null) throw new Error('no game running');
  return s.state.game.state as PlaceholderState;
};

const lastView = (s: TestSession, conn: string): PlaceholderView | null => {
  const m = [...(s.inbox.get(conn) ?? [])]
    .reverse()
    .find((x): x is Extract<ServerMessage, { t: 'state' }> => x.t === 'state');
  return (m?.game?.view ?? null) as PlaceholderView | null;
};

/** The vote-phase answer id written by this player. */
const answerIdOf = (s: TestSession, playerId: string): string => {
  const found = gameState(s).answers.find((x) => x.authorId === playerId);
  if (!found) throw new Error('no answer');
  return found.id;
};

/** Everyone answers; the room is now in the vote phase. */
function toVote() {
  const ctx = started();
  const { s, a, b, c } = ctx;
  s.send(a.id, answer('alpha'));
  s.send(b.id, answer('bravo'));
  s.send(c.id, answer('charlie'));
  return ctx;
}

describe('game runner', () => {
  it('start validation', () => {
    const { s, a } = lobby();
    s.send(a.id, { v, t: 'start_game' });
    expect(s.errorCode(a.id)).toBe('FORBIDDEN');
    expect(s.state.phase).toBe('lobby');

    s.send('host', { v, t: 'start_game' });
    expect(s.state.phase).toBe('playing');
    for (const conn of ['host', 'conn-a', 'conn-b', 'conn-c']) {
      const m = s.last(conn);
      expect(m?.t).toBe('state');
      if (m?.t === 'state') {
        expect(m.room.phase).toBe('playing');
        expect(m.game?.id).toBe('placeholder');
      }
    }
    // each viewer got their own view
    expect(lastView(s, 'conn-a')?.phase).toBe('write');

    s.send('host', { v, t: 'start_game' });
    expect(s.errorCode('host')).toBe('PHASE');
  });

  it('start refuses without a selected game, without humans and with too many players', () => {
    const none = new TestSession();
    none.joinHost('host');
    none.joinPlayer('a', 'Ann');
    none.joinPlayer('b', 'Bea');
    none.send('host', { v, t: 'start_game' });
    expect(none.errorCode('host')).toBe('INVALID');

    // no humans at all: bots alone never start a game
    const empty = new TestSession();
    empty.joinHost('host');
    empty.send('host', { v, t: 'select_game', gameId: 'placeholder' });
    empty.send('host', { v, t: 'start_game' });
    expect(empty.errorCode('host')).toBe('INVALID');
    expect(empty.state.phase).toBe('lobby');
    expect(empty.state.game).toBeNull();
    expect(empty.state.players).toEqual([]);

    const many = new TestSession();
    many.joinHost('host');
    for (let i = 0; i < 9; i++) many.joinPlayer(`p${i}`, `Player${String.fromCharCode(65 + i)}`);
    many.send('host', { v, t: 'select_game', gameId: 'placeholder' });
    many.send('host', { v, t: 'start_game' });
    expect(many.errorCode('host')).toBe('INVALID');
  });

  it("room never sends another viewer's view", () => {
    const { s, a, b, c } = started();
    const check = (label: string) => {
      const game = s.state.game;
      if (game === null) return;
      for (const bound of s.state.connections) {
        const viewer =
          bound.identity.kind === 'host'
            ? ({ kind: 'host' } as const)
            : ({ kind: 'player', id: bound.identity.id } as const);
        const expected = placeholderPlugin.viewFor(game.state as PlaceholderState, viewer);
        expect(lastView(s, bound.id), `${label}: ${bound.id}`).toEqual(expected);
      }
    };
    check('start');
    s.send(a.id, answer('zebra stripes'));
    check('one answer');
    for (const other of [b.id, c.id, 'host']) {
      expect(
        JSON.stringify(s.inbox.get(other)?.at(-1)),
        'a draft is never sent to anyone else',
      ).not.toContain('zebra');
    }
    s.send(b.id, answer('bravo'));
    s.send(c.id, answer('charlie'));
    check('vote phase');
    s.send(a.id, voteFor(answerIdOf(s, b.playerId)));
    check('first vote');
    s.send(b.id, voteFor(answerIdOf(s, c.playerId)));

    // before results nobody's view contains authors or other players' votes
    for (const send of s.sent) {
      if (send.msg.t !== 'state' || send.msg.game === null) continue;
      const view = send.msg.game.view as PlaceholderView;
      const text = JSON.stringify(send.msg);
      for (const token of [a.token, b.token, c.token, s.hostToken])
        expect(text).not.toContain(token);
      if (view.phase !== 'results') {
        expect(view.answers.every((x) => x.author === null && x.votes === null)).toBe(true);
        expect(text).not.toContain('authorId');
        // the room view lists names, but the game view must not repeat them
        expect(JSON.stringify(view)).not.toMatch(/Zelda|Quentin|Ottilie/);
      }
      // my own vote only
      const recipient = s.state.connections.find((x) => x.id === send.to)?.identity;
      if (recipient?.kind === 'player' && view.myVote !== null) {
        expect(gameState(s).votes[recipient.id] ?? view.myVote).toBe(view.myVote);
      }
      if (recipient?.kind === 'host') expect(view.myVote).toBeNull();
    }

    s.send(c.id, voteFor(answerIdOf(s, a.playerId)));
    check('after the game ended');
    // the game ended: room is in results with the scoreboard from the room state
    expect(s.state.phase).toBe('results');
    expect(s.state.game).toBeNull();
    const finalState = s.last('conn-a');
    expect(finalState?.t === 'state' && finalState.game).toBeNull();
  });

  it('actor comes from connection', () => {
    const { s, a, b, c } = toVote();
    // an unbound connection cannot send intents
    s.open('stranger');
    s.send('stranger', voteFor(answerIdOf(s, a.playerId)));
    expect(s.errorCode('stranger')).toBe('FORBIDDEN');

    // the same message is judged against whoever the connection is bound as
    const ownAnswer = answerIdOf(s, a.playerId);
    const before = s.state.game;
    s.send(a.id, voteFor(ownAnswer)); // A voting for A's own answer
    expect(s.state.game?.state).toBe(before?.state);
    s.send(b.id, voteFor(ownAnswer)); // B voting for A's answer is fine
    expect(gameState(s).votes[b.playerId]).toBe(ownAnswer);
    expect(gameState(s).votes[a.playerId]).toBeUndefined();

    // a host intent the plugin treats as player-only changes nothing
    const hostBefore = s.state.game?.state;
    s.send('host', voteFor(answerIdOf(s, c.playerId)));
    expect(s.state.game?.state).toBe(hostBefore);
    expect(Object.keys(gameState(s).votes)).toEqual([b.playerId]);
  });

  it('rejects malformed intents without counting a plugin failure', () => {
    const { s, a } = started();
    s.send(a.id, { v, t: 'game', intent: { kind: 'nope' } });
    expect(s.errorCode(a.id)).toBe('INVALID');
    s.send(a.id, { v, t: 'game', intent: 'x'.repeat(10) });
    expect(s.errorCode(a.id)).toBe('INVALID');
    expect(s.state.game?.failures).toBe(0);
  });

  it('plugin timers', () => {
    const { s, a, b, c } = started();
    const write = 'game:write:1';
    expect(s.state.timers[write]).toBe(s.env.clock.now() + 30_000);
    const alarmAt = s.state.timers[write];
    expect(Math.min(...Object.values(s.state.timers))).toBe(alarmAt);

    // an intent that ends the write phase cancels its timer and schedules the vote timer
    s.send(a.id, answer('a'));
    s.send(b.id, answer('b'));
    s.send(c.id, answer('c'));
    expect(s.state.timers[write]).toBeUndefined();
    expect(s.state.timers['game:vote:1']).toBeDefined();

    // a stale write timer firing now is harmless
    const stale = { ...s.state, timers: { ...s.state.timers, [write]: 1 } };
    s.state = stale;
    const gameBefore = s.state.game?.state;
    s.alarm(s.env.clock.now());
    expect(s.state.game?.state).toBe(gameBefore);
    expect(s.state.timers[write]).toBeUndefined();

    // the vote timer reaches onTimer and ends the game
    const voteAt = s.state.timers['game:vote:1'] ?? 0;
    const r = s.alarm(voteAt);
    expect(s.state.phase).toBe('results');
    expect(r.alarmAt).toBeNull();
    expect(s.state.timers).toEqual({});
  });

  it('a write timer that fires first fills missing answers and opens voting', () => {
    const { s, a } = started();
    s.send(a.id, answer('only me'));
    s.alarm(s.state.timers['game:write:1'] ?? 0);
    expect(gameState(s).phase).toBe('vote');
    expect(gameState(s).answers).toHaveLength(3);
    expect(lastView(s, 'host')?.phase).toBe('vote');
  });

  it('scores persist across games', () => {
    const { s, a, b, c } = toVote();
    s.send(a.id, voteFor(answerIdOf(s, b.playerId)));
    s.send(b.id, voteFor(answerIdOf(s, c.playerId)));
    s.send(c.id, voteFor(answerIdOf(s, b.playerId)));
    expect(s.state.phase).toBe('results');
    const scoreOf = (id: string) => s.state.players.find((p) => p.id === id)?.score;
    // B got 2 votes (everyone else) plus the unanimous bonus, C got 1, A got 0
    expect([scoreOf(a.playerId), scoreOf(b.playerId), scoreOf(c.playerId)]).toEqual([0, 3, 1]);

    s.send(a.id, { v, t: 'back_to_lobby' });
    expect(s.errorCode(a.id)).toBe('FORBIDDEN');
    s.send('host', { v, t: 'back_to_lobby' });
    expect(s.state.phase).toBe('lobby');
    expect(scoreOf(b.playerId)).toBe(3);
    s.send('host', { v, t: 'back_to_lobby' });
    expect(s.errorCode('host')).toBe('PHASE');
    const lobbyState = s.last('conn-a');
    expect(lobbyState?.t === 'state' && lobbyState.room.players.map((p) => p.score)).toEqual([
      0, 3, 1,
    ]);

    // second game accumulates
    s.send('host', { v, t: 'start_game' });
    expect(s.state.phase).toBe('playing');
    s.send(a.id, answer('a2'));
    s.send(b.id, answer('b2'));
    s.send(c.id, answer('c2'));
    s.send(a.id, voteFor(answerIdOf(s, c.playerId)));
    s.send(b.id, voteFor(answerIdOf(s, c.playerId)));
    s.send(c.id, voteFor(answerIdOf(s, a.playerId)));
    expect(s.state.phase).toBe('results');
    expect([scoreOf(a.playerId), scoreOf(b.playerId), scoreOf(c.playerId)]).toEqual([1, 3, 4]);
  });

  it('end_game is host only and ends without scores', () => {
    const { s, a } = started();
    s.send(a.id, { v, t: 'end_game' });
    expect(s.errorCode(a.id)).toBe('FORBIDDEN');
    s.send('host', { v, t: 'end_game' });
    expect(s.state.phase).toBe('results');
    expect(s.state.game).toBeNull();
    expect(s.state.players.every((p) => p.score === 0)).toBe(true);
    expect(Object.keys(s.state.timers)).toEqual([]);
    s.send('host', { v, t: 'end_game' });
    expect(s.errorCode('host')).toBe('PHASE');
  });

  it('player status reaches the game: disconnect, reconnect with replay, kick and seat expiry', () => {
    const { s, a, b, c } = started();
    s.disconnect(b.id);
    expect(Object.hasOwn(gameState(s).submitted, b.playerId)).toBe(true);
    expect(lastView(s, 'host')?.submittedCount).toBe(1);

    // the returning player gets the current game view straight away
    s.open('b2');
    s.send('b2', { v, t: 'join', role: 'player', token: b.token });
    expect(s.inbox.get('b2')?.map((m) => m.t)).toEqual(['welcome', 'state']);
    const replay = lastView(s, 'b2');
    expect(replay).toEqual(
      placeholderPlugin.viewFor(gameState(s), { kind: 'player', id: b.playerId }),
    );
    expect(replay?.mySubmitted).toBe(true);

    // a kick makes the player leave the game, which no longer waits for them
    s.send('host', { v, t: 'kick', playerId: c.playerId });
    expect(gameState(s).gone).toEqual([c.playerId]);
    s.send(a.id, answer('a'));
    expect(gameState(s).phase).toBe('vote');
  });

  it('seat expiry tells the game the player left', () => {
    const { s, a } = lobby({ config: { maxPlayers: 12, seatHoldMs: 5000 } });
    s.send('host', { v, t: 'start_game' });
    s.disconnect(a.id);
    expect(gameState(s).gone).toEqual([]);
    s.alarm(s.env.clock.now() + 5000);
    expect(s.state.players.some((p) => p.id === a.playerId)).toBe(false);
    expect(gameState(s).gone).toEqual([a.playerId]);
  });

  it('room survives hibernation mid-game', () => {
    const run = (hibernate: boolean) => {
      const { s, a, b, c } = lobby();
      const step = (fn: () => void) => {
        if (hibernate) {
          s.state = JSON.parse(JSON.stringify(s.state)) as typeof s.state;
          assertJsonRoundTrip(s.state);
        }
        fn();
      };
      step(() => s.send('host', { v, t: 'start_game' }));
      step(() => s.send(a.id, answer('alpha')));
      step(() => s.disconnect(b.id));
      step(() => s.alarm(s.state.timers['game:write:1'] ?? 0));
      step(() => s.send(a.id, voteFor(answerIdOf(s, c.playerId))));
      step(() => s.send(c.id, voteFor(answerIdOf(s, a.playerId))));
      step(() => s.alarm(s.state.timers['game:vote:1'] ?? 0));
      return {
        state: s.state,
        sent: s.sent,
        views: ['host', a.id, c.id].map((id) => lastView(s, id)),
      };
    };
    const straight = run(false);
    const restored = run(true);
    expect(restored.state).toEqual(straight.state);
    expect(restored.sent).toEqual(straight.sent);
    expect(restored.views).toEqual(straight.views);
    expect(straight.state.phase).toBe('results');
  });

  describe('plugin errors', () => {
    const makeEnv = (mode: {
      throwIn: 'none' | 'intent' | 'timer' | 'init' | 'view' | 'badState';
    }) => {
      const logs: LogEntry[] = [];
      const plugin = defineGamePlugin<{ n: number }, { kind: 'poke' }, { n: number }>({
        manifest: GAME_MANIFESTS[0],
        intentSchema: z.object({ kind: z.literal('poke') }),
        init: () => {
          if (mode.throwIn === 'init') throw new Error('secret user text');
          return { state: { n: 0 }, effects: [{ type: 'schedule', timerId: 't', atMs: 99_999 }] };
        },
        onIntent: (state) => {
          if (mode.throwIn === 'intent') throw new Error('secret user text');
          if (mode.throwIn === 'badState')
            return { state: { n: new Map() as unknown as number }, effects: [] };
          return { state: { n: state.n + 1 }, effects: [] };
        },
        onTimer: (state) => {
          if (mode.throwIn === 'timer') throw new Error('boom');
          return { state: { n: state.n + 100 }, effects: [] };
        },
        viewFor: (state) => {
          if (mode.throwIn === 'view') throw new Error('view boom');
          return { n: state.n };
        },
      });
      const registry = createGameRegistry([eraseGamePlugin(plugin)]);
      const s = new TestSession({ registry, log: (e) => logs.push(e), debug: true });
      s.joinHost('host');
      const a = s.joinPlayer('conn-a', 'Zelda');
      s.joinPlayer('conn-b', 'Quentin');
      s.send('host', { v, t: 'select_game', gameId: 'placeholder' });
      return { s, a, logs, mode };
    };
    const poke: ClientMessage = { v, t: 'game', intent: { kind: 'poke' } };

    it('plugin errors are contained', () => {
      const { s, a, logs, mode } = makeEnv({ throwIn: 'none' });
      s.send('host', { v, t: 'start_game' });
      expect(s.state.phase).toBe('playing');
      mode.throwIn = 'intent';
      const before = s.state.game;
      s.send(a.id, poke);
      expect(s.errorCode(a.id)).toBe('INVALID');
      expect(s.state.game?.state).toBe(before?.state);
      expect(s.state.game?.failures).toBe(1);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        level: 'error',
        event: 'game.intent_failed',
        roomCode: 'ABCD',
        code: 'PLUGIN_ERROR',
      });
      expect(JSON.stringify(logs)).not.toContain('secret user text');

      // a success resets the count
      mode.throwIn = 'none';
      s.send(a.id, poke);
      expect(s.state.game?.failures).toBe(0);
      expect((s.state.game?.state as { n: number }).n).toBe(1);

      // three failures in a row end the game safely
      mode.throwIn = 'intent';
      for (let i = 0; i < MAX_PLUGIN_FAILURES; i++) s.send(a.id, poke);
      expect(s.state.phase).toBe('results');
      expect(s.state.game).toBeNull();
      expect(logs.filter((l) => l.event === 'game.aborted')).toHaveLength(1);
      expect(s.state.players.map((p) => p.score)).toEqual([0, 0]);
    });

    it('failing timers count too and a thrown init never starts a game', () => {
      const t = makeEnv({ throwIn: 'none' });
      t.s.send('host', { v, t: 'start_game' });
      t.mode.throwIn = 'timer';
      for (let i = 0; i < MAX_PLUGIN_FAILURES; i++) {
        t.s.state = { ...t.s.state, timers: { 'game:t': 1 } };
        t.s.alarm(t.s.env.clock.now() + 1);
      }
      expect(t.s.state.phase).toBe('results');

      const i = makeEnv({ throwIn: 'init' });
      i.s.send('host', { v, t: 'start_game' });
      expect(i.s.errorCode('host')).toBe('INVALID');
      expect(i.s.state.phase).toBe('lobby');
      expect(i.s.state.game).toBeNull();
      expect(i.logs[0]).toMatchObject({ event: 'game.init_failed' });
    });

    it('state that cannot survive JSON is a contained failure in debug mode', () => {
      const { s, a, mode, logs } = makeEnv({ throwIn: 'none' });
      s.send('host', { v, t: 'start_game' });
      mode.throwIn = 'badState';
      const before = s.state.game?.state;
      s.send(a.id, poke);
      expect(s.errorCode(a.id)).toBe('INVALID');
      expect(s.state.game?.state).toBe(before);
      expect(logs[0]?.event).toBe('game.intent_failed');
    });

    it('a view that throws sends no game view but keeps the room alive', () => {
      const { s, a, mode, logs } = makeEnv({ throwIn: 'view' });
      s.send('host', { v, t: 'start_game' });
      expect(s.state.phase).toBe('playing');
      const m = s.last(a.id);
      expect(m?.t === 'state' && m.game).toBeNull();
      expect(logs.some((l) => l.event === 'game.view_failed')).toBe(true);
      mode.throwIn = 'none';
      s.send(a.id, poke);
      const after = s.last(a.id);
      expect(after?.t === 'state' && after.game?.view).toEqual({ n: 1 });
    });
  });

  it('the shipped placeholder state round-trips through JSON after every room step', () => {
    const { s, a, b, c } = toVote();
    s.send(a.id, voteFor(answerIdOf(s, b.playerId)));
    assertJsonRoundTrip(s.state);
    expect(s.state.game?.rngState).toEqual(expect.any(Number));
    s.send(b.id, voteFor(answerIdOf(s, c.playerId)));
    s.send(c.id, voteFor(answerIdOf(s, a.playerId)));
    assertJsonRoundTrip(s.state);
  });
});
