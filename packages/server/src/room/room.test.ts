import { describe, expect, it } from 'vitest';
import {
  assertJsonRoundTrip,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from '@office-arcade/shared';
import { handleDisconnect, handleMessage } from './room';
import { TestSession, join } from './test-session';

const v = PROTOCOL_VERSION;

const stateOf = (m: ServerMessage | undefined) => {
  if (m?.t !== 'state') throw new Error(`expected state, got ${JSON.stringify(m)}`);
  return m;
};

describe('room', () => {
  it('join and broadcast', () => {
    const s = new TestSession();
    s.joinHost('h');
    const a = s.joinPlayer('a', 'Ana');
    const b = s.joinPlayer('b', 'Bo');

    const welcomeA = s.inbox.get('a')?.find((m) => m.t === 'welcome');
    const welcomeB = s.inbox.get('b')?.find((m) => m.t === 'welcome');
    expect(welcomeA).toMatchObject({
      t: 'welcome',
      code: 'ABCD',
      playerId: a.playerId,
      role: 'player',
      token: a.token,
    });
    expect(welcomeB).toMatchObject({ playerId: b.playerId, token: b.token });
    expect(a.token).not.toBe(b.token);

    for (const id of ['h', 'a', 'b']) {
      const st = stateOf(s.last(id));
      expect(st.room.players.map((p) => p.name)).toEqual(['Ana', 'Bo']);
      expect(st.room.hostConnected).toBe(true);
      expect(st.seq).toBe(s.state.seq);
    }
    // a was told about b joining; welcome comes before the state in the joiner's inbox
    const types = s.inbox.get('b')?.map((m) => m.t);
    expect(types).toEqual(['welcome', 'state']);
  });

  it('host welcome has no player id and no token', () => {
    const s = new TestSession();
    s.joinHost('h');
    expect(s.inbox.get('h')?.[0]).toMatchObject({ t: 'welcome', playerId: null, role: 'host' });
    expect(JSON.stringify(s.inbox.get('h')?.[0])).not.toContain('token');
  });

  it('host needs the host token and a second host replaces the first', () => {
    const s = new TestSession();
    s.open('bad');
    s.send('bad', { v, t: 'join', role: 'host', token: 'nope' });
    expect(s.errorCode('bad')).toBe('FORBIDDEN');
    s.open('bad2');
    s.send('bad2', { v, t: 'join', role: 'host' });
    expect(s.errorCode('bad2')).toBe('FORBIDDEN');

    s.joinHost('h1');
    s.joinHost('h2');
    expect(s.closed).toContainEqual({ conn: 'h1', reason: 'replaced' });
    expect(s.state.connections.map((c) => c.id)).toEqual(['h2']);
    // the replaced socket closing later must not flip hostConnected
    s.disconnect('h1');
    expect(s.state.hostConnected).toBe(true);
    s.disconnect('h2');
    expect(s.state.hostConnected).toBe(false);
  });

  it('reconnect with token', () => {
    const s = new TestSession();
    s.joinHost('h');
    const a = s.joinPlayer('a', 'Ana');
    s.joinPlayer('b', 'Bo');
    s.disconnect('a');
    expect(stateOf(s.last('h')).room.players.find((p) => p.id === a.playerId)?.connected).toBe(
      false,
    );

    s.open('a2');
    s.send('a2', join('ignored', a.token));
    const msgs = s.inbox.get('a2') ?? [];
    expect(msgs[0]).toMatchObject({ t: 'welcome', playerId: a.playerId, token: a.token });
    expect(stateOf(msgs[1]).room.players.find((p) => p.id === a.playerId)?.connected).toBe(true);
    expect(s.state.players).toHaveLength(2);
    expect(s.state.players.find((p) => p.id === a.playerId)?.name).toBe('Ana');
    expect(stateOf(s.last('h')).room.players.every((p) => p.connected)).toBe(true);
  });

  it('reconnect replaces a still-open older socket for the same player', () => {
    const s = new TestSession();
    const a = s.joinPlayer('a', 'Ana');
    s.open('a2');
    s.send('a2', join('x', a.token));
    expect(s.closed).toContainEqual({ conn: 'a', reason: 'replaced' });
    s.disconnect('a');
    expect(s.state.players[0]?.connected).toBe(true);
  });

  it('reconnect works while locked and after the game started, an unknown or kicked token does not', () => {
    const s = new TestSession();
    s.joinHost('h');
    const a = s.joinPlayer('a', 'Ana');
    const b = s.joinPlayer('b', 'Bo');
    s.send('h', { v, t: 'lock', locked: true });
    s.disconnect('a');
    s.open('a2');
    s.send('a2', join('', a.token));
    expect(s.inbox.get('a2')?.[0]?.t).toBe('welcome');

    s.send('h', { v, t: 'kick', playerId: b.playerId });
    s.open('b2');
    s.send('b2', join('Bo', b.token));
    expect(s.errorCode('b2')).toBe('NOT_FOUND');

    s.open('x');
    s.send('x', join('Zed', 'made-up'));
    expect(s.errorCode('x')).toBe('NOT_FOUND');
  });

  describe('join errors', () => {
    const cases: [string, (s: TestSession) => ClientMessage, string][] = [
      [
        'locked',
        (s) => {
          s.send('h', { v, t: 'lock', locked: true });
          return join('Zed');
        },
        'FORBIDDEN',
      ],
      [
        'full',
        (s) => {
          for (let i = 0; i < 12; i++)
            s.joinPlayer(`c${i}`, `Player${String.fromCharCode(65 + i)}`);
          return join('Zed');
        },
        'FULL',
      ],
      [
        'duplicate name',
        (s) => {
          s.joinPlayer('d', 'Dana');
          return join('Dana');
        },
        'INVALID',
      ],
      [
        'duplicate name, other case',
        (s) => {
          s.joinPlayer('d', 'Dana');
          return join('dANA');
        },
        'INVALID',
      ],
      [
        'duplicate name after normalization',
        (s) => {
          s.joinPlayer('d', 'Dana');
          return join('  dana  ');
        },
        'INVALID',
      ],
      ['banned name', () => join('admin'), 'INVALID'],
      ['empty name', () => join('   '), 'INVALID'],
      ['missing name', () => ({ v, t: 'join', role: 'player' }), 'INVALID'],
      [
        'after start without token',
        (s) => {
          s.state = { ...s.state, phase: 'playing' };
          return join('Zed');
        },
        'PHASE',
      ],
    ];
    it.each(cases)('%s', (_name, setup, code) => {
      const s = new TestSession();
      s.joinHost('h');
      const msg = setup(s);
      const before = s.state;
      s.open('new');
      s.send('new', msg);
      expect(s.errorCode('new')).toBe(code);
      expect(s.state).toEqual(before);
      expect(s.identities.get('new')).toBeNull();
    });

    it('an unbound connection sending anything but join is FORBIDDEN', () => {
      const s = new TestSession();
      s.joinHost('h');
      s.open('u');
      for (const msg of [
        { v, t: 'kick', playerId: 'p1' },
        { v, t: 'lock', locked: true },
        { v, t: 'select_game', gameId: 'placeholder' },
        { v, t: 'start_game' },
        { v, t: 'game', intent: {} },
      ] satisfies ClientMessage[]) {
        s.send('u', msg);
        expect(s.errorCode('u'), msg.t).toBe('FORBIDDEN');
      }
      expect(s.state.locked).toBe(false);
    });

    it('a bound connection cannot join again', () => {
      const s = new TestSession();
      s.joinPlayer('a', 'Ana');
      s.send('a', join('Other'));
      expect(s.errorCode('a')).toBe('INVALID');
      expect(s.state.players).toHaveLength(1);
    });
  });

  it('host only controls', () => {
    const s = new TestSession();
    s.joinHost('h');
    const a = s.joinPlayer('a', 'Ana');
    const b = s.joinPlayer('b', 'Bo');
    const before = s.state;
    for (const msg of [
      { v, t: 'kick', playerId: b.playerId },
      { v, t: 'lock', locked: true },
      { v, t: 'select_game', gameId: 'placeholder' },
    ] satisfies ClientMessage[]) {
      s.send(a.id, msg);
      expect(s.errorCode(a.id), msg.t).toBe('FORBIDDEN');
      expect(s.state).toEqual(before);
    }

    s.send('h', { v, t: 'lock', locked: true });
    expect(s.state.locked).toBe(true);
    expect(stateOf(s.last('a')).room.locked).toBe(true);
    s.send('h', { v, t: 'select_game', gameId: 'placeholder' });
    expect(s.state.selectedGameId).toBe('placeholder');
    s.send('h', { v, t: 'kick', playerId: b.playerId });
    expect(s.state.players.map((p) => p.id)).toEqual([a.playerId]);
    expect(s.inbox.get('b')?.at(-1)).toEqual({ v, t: 'kicked' });
    expect(s.closed).toContainEqual({ conn: 'b', reason: 'kicked' });
    expect(stateOf(s.last('a')).room.players).toHaveLength(1);
  });

  it('select game validates id', () => {
    const s = new TestSession();
    s.joinHost('h');
    s.send('h', { v, t: 'select_game', gameId: 'nope' });
    expect(s.errorCode('h')).toBe('INVALID');
    expect(s.state.selectedGameId).toBeNull();
    s.state = { ...s.state, phase: 'results' };
    s.send('h', { v, t: 'select_game', gameId: 'placeholder' });
    expect(s.errorCode('h')).toBe('PHASE');
  });

  it('kick of an unknown player is NOT_FOUND and unlock works', () => {
    const s = new TestSession();
    s.joinHost('h');
    s.send('h', { v, t: 'kick', playerId: 'ghost' });
    expect(s.errorCode('h')).toBe('NOT_FOUND');
    s.send('h', { v, t: 'lock', locked: true });
    const seq = s.state.seq;
    s.send('h', { v, t: 'lock', locked: true });
    expect(s.state.seq).toBe(seq);
    s.send('h', { v, t: 'lock', locked: false });
    expect(s.state.locked).toBe(false);
  });

  it('game messages go to the game runner by default, or to an injected handler', () => {
    const s = new TestSession();
    s.joinHost('h');
    // with no game selected or running, the runner refuses each one with a typed error
    s.send('h', { v, t: 'start_game' });
    expect(s.errorCode('h')).toBe('INVALID');
    for (const t of ['end_game', 'back_to_lobby'] as const) {
      s.send('h', { v, t });
      expect(s.errorCode('h')).toBe('PHASE');
    }
    s.send('h', { v, t: 'game', intent: { x: 1 } });
    expect(s.errorCode('h')).toBe('PHASE');

    const seen: string[] = [];
    const s2 = new TestSession({
      onGameMessage: (state, _conn, msg) => {
        seen.push(msg.t);
        return { state, sends: [], close: [], alarmAt: null };
      },
    });
    s2.joinHost('h');
    s2.send('h', { v, t: 'start_game' });
    expect(seen).toEqual(['start_game']);
  });

  it('every state change bumps seq and disconnects broadcast', () => {
    const s = new TestSession();
    const seqs: number[] = [s.state.seq];
    s.joinHost('h');
    seqs.push(s.state.seq);
    s.joinPlayer('a', 'Ana');
    seqs.push(s.state.seq);
    s.disconnect('a');
    seqs.push(s.state.seq);
    expect(seqs).toEqual([0, 1, 2, 3]);
    expect(stateOf(s.last('h')).seq).toBe(3);
    // a stale disconnect changes nothing
    const before = s.state;
    s.disconnect('never-existed');
    expect(s.state).toBe(before);
  });

  it('room never leaks tokens', () => {
    const s = new TestSession();
    s.joinHost('conn-host');
    const a = s.joinPlayer('conn-a', 'Ana');
    const b = s.joinPlayer('conn-b', 'Bo');
    const c = s.joinPlayer('conn-c', 'Cy');
    s.send('conn-host', { v, t: 'lock', locked: true });
    s.send('conn-host', { v, t: 'select_game', gameId: 'placeholder' });
    s.disconnect('conn-b');
    s.open('conn-b2');
    s.send('conn-b2', join('', b.token));
    s.send('conn-a', { v, t: 'kick', playerId: c.playerId }); // forbidden, produces an error
    s.send('conn-host', { v, t: 'kick', playerId: c.playerId });

    const tokens = { [a.id]: a.token, [b.id]: b.token, [c.id]: c.token };
    for (const send of s.sent) {
      const text = JSON.stringify(send.msg);
      expect(text, 'host token').not.toContain(s.hostToken);
      for (const connId of ['conn-host', 'conn-a', 'conn-b', 'conn-b2', 'conn-c']) {
        expect(text, `connection id ${connId}`).not.toContain(connId);
      }
      expect(text).not.toContain('connectionId');
      for (const [owner, token] of Object.entries(tokens)) {
        if (text.includes(token)) {
          // only a welcome to that player's own connection may carry its token
          expect(send.msg.t).toBe('welcome');
          const recipients = owner === 'conn-b' ? ['conn-b', 'conn-b2'] : [owner];
          expect(recipients).toContain(send.to);
        }
      }
      if (send.msg.t === 'state') expect(text).not.toContain('"token"');
    }
    expect(s.sent.some((m) => m.msg.t === 'welcome')).toBe(true);
  });

  it('room state round trips', () => {
    const run = (roundTrip: boolean) => {
      const s = new TestSession();
      const step = (id: string, msg: ClientMessage) => {
        if (roundTrip) s.state = JSON.parse(JSON.stringify(s.state)) as typeof s.state;
        s.send(id, msg);
        assertJsonRoundTrip(s.state);
      };
      s.open('h');
      step('h', { v, t: 'join', role: 'host', token: s.hostToken });
      s.open('a');
      step('a', join('Ana'));
      s.open('b');
      step('b', join('Bo'));
      step('h', { v, t: 'lock', locked: true });
      step('h', { v, t: 'select_game', gameId: 'placeholder' });
      if (roundTrip) s.state = JSON.parse(JSON.stringify(s.state)) as typeof s.state;
      s.disconnect('a');
      assertJsonRoundTrip(s.state);
      step('h', { v, t: 'kick', playerId: 'p2' });
      return { state: s.state, sent: s.sent };
    };
    expect(run(true)).toEqual(run(false));
  });

  it('never throws on odd input', () => {
    const s = new TestSession();
    const conn = { id: 'x', identity: null };
    expect(() => handleDisconnect(s.state, conn, s.env)).not.toThrow();
    expect(() =>
      handleMessage(s.state, conn, { v, t: 'kick', playerId: '' } as never, s.env),
    ).not.toThrow();
  });
});
