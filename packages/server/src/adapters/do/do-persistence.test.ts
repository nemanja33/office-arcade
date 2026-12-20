import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@office-arcade/shared';
import type { PlaceholderView } from '../../../../../games/placeholder/server/view';
import {
  DEFAULT_COST_GUARD,
  dueAction,
  planAlarm,
  resolveCostGuard,
  type CostGuardConfig,
} from './cost-guard';
import { createStorageStore } from './room-store';
import { Harness } from './test-harness';

const v = PROTOCOL_VERSION;
const guard = (over: Partial<CostGuardConfig> = {}): CostGuardConfig => ({
  ...DEFAULT_COST_GUARD,
  ...over,
});

/** A harness whose store is the real storage-backed one over the fake storage. */
function storageHarness(g?: CostGuardConfig) {
  const holder: { h: Harness | null } = { h: null };
  const lazyStorage = {
    get: (k: string) => holder.h?.ctx.storage.get(k) ?? Promise.resolve(undefined),
    put: (k: string, val: unknown) => holder.h?.ctx.storage.put(k, val) ?? Promise.resolve(),
    deleteAll: () => holder.h?.ctx.storage.deleteAll() ?? Promise.resolve(),
    setAlarm: (t: number) => holder.h?.ctx.storage.setAlarm(t) ?? Promise.resolve(),
    getAlarm: () => Promise.resolve(holder.h?.ctx.alarm ?? null),
    deleteAlarm: () => holder.h?.ctx.storage.deleteAlarm() ?? Promise.resolve(),
  };
  const h = new Harness(createStorageStore(lazyStorage), g);
  holder.h = h;
  return h;
}

describe('do persistence', () => {
  it('rehydrates mid-game', async () => {
    const h = storageHarness();
    const token = await h.start();
    const host = await h.joinHost(token);
    const a = await h.joinPlayer('Zelda');
    const b = await h.joinPlayer('Quentin');
    await h.send(host, { v, t: 'select_game', gameId: 'placeholder' });
    await h.send(host, { v, t: 'start_game' });
    await h.send(a.ws, { v, t: 'game', intent: { kind: 'answer', text: 'before eviction' } });
    // eviction: the object is rebuilt; only storage and the sockets' attachments remain
    await h.rebuild();
    await h.send(b.ws, { v, t: 'game', intent: { kind: 'answer', text: 'after eviction' } });
    const view = a.ws.lastState?.game?.view as PlaceholderView;
    expect(view.phase).toBe('vote');
    expect(view.answers).toHaveLength(2);
    expect(a.ws.lastState?.room.players.map((p) => p.name)).toEqual(['Zelda', 'Quentin']);
    // the token issued before eviction still reconnects
    const back = h.connect();
    await h.send(back, { v, t: 'join', role: 'player', token: a.token });
    expect(back.messages.find((m) => m.t === 'welcome')).toMatchObject({ playerId: a.id });
  });

  it('writes on change only', async () => {
    const h = storageHarness();
    const token = await h.start();
    expect(h.ctx.puts).toBe(1);
    const host = await h.joinHost(token);
    expect(h.ctx.puts).toBe(2);
    await h.send(host, { v, t: 'select_game', gameId: 'placeholder' });
    expect(h.ctx.puts).toBe(3);
    await h.send(host, { v, t: 'select_game', gameId: 'placeholder' });
    const afterRepeat = h.ctx.puts;
    // rejected and malformed frames never write
    const stranger = h.connect();
    await h.send(stranger, 'x'.repeat(5000));
    await h.send(stranger, '{not json');
    await h.send(stranger, { v, t: 'lock', locked: true });
    expect(h.ctx.puts).toBe(afterRepeat);
    // a new socket that has not joined does not write either
    h.connect();
    expect(h.ctx.puts).toBe(afterRepeat);
  });

  it('create is exclusive', async () => {
    const h = storageHarness();
    await h.host.init();
    const [first, second] = await Promise.all([h.host.create('ABCD'), h.host.create('ABCD')]);
    expect([first, second].filter((r) => r !== null)).toHaveLength(1);
    expect(h.ctx.puts).toBe(1);
    // and after a rebuild the persisted room still reports a collision
    await h.rebuild();
    expect(await h.host.create('ABCD')).toBeNull();
  });

  it('a failed first save leaves no half-created room', async () => {
    const h = storageHarness();
    await h.host.init();
    h.ctx.storage.put = () => Promise.reject(new Error('disk'));
    await expect(h.host.create('ABCD')).rejects.toThrow('disk');
    expect(h.host.created).toBe(false);
  });

  describe('idle and lifetime', () => {
    const idleGuard = guard({ idleTtlMs: 1000, maxRoomLifetimeMs: 100_000 });

    it('idle cleanup', async () => {
      const h = storageHarness(idleGuard);
      const token = await h.start();
      const host = await h.joinHost(token);
      host.close();
      await h.host.close(host);
      const t0 = h.now;
      expect(h.ctx.alarm).toBe(t0 + 1000);
      h.now = t0 + 1000;
      await h.host.alarm();
      expect(h.ctx.deleteAlls).toBe(1);
      expect(h.ctx.kv.size).toBe(0);
      expect(h.ctx.alarm).toBeNull();
      expect(h.host.created).toBe(false);
      // a later join is refused as unknown: the Worker sees `created === false` and answers 404
      await h.rebuild();
      expect(h.host.created).toBe(false);
    });

    it('activity rearms', async () => {
      const h = storageHarness(idleGuard);
      const token = await h.start();
      const host = await h.joinHost(token);
      host.close();
      await h.host.close(host);
      const t0 = h.now;
      h.now = t0 + 900;
      const again = await h.joinHost(token);
      // someone is connected, so there is no idle deadline any more, only the lifetime cap
      expect(h.ctx.alarm).toBe(h.createdAt() + 100_000);
      // an early alarm with a socket present does nothing destructive
      h.now = t0 + 1500;
      await h.host.alarm();
      expect(h.ctx.deleteAlls).toBe(0);
      again.close();
      await h.host.close(again);
      expect(h.ctx.alarm).toBe(h.now + 1000);
    });

    it('max lifetime', async () => {
      const h = storageHarness(guard({ idleTtlMs: 1_000_000, maxRoomLifetimeMs: 5000 }));
      const token = await h.start();
      const host = await h.joinHost(token);
      const ana = await h.joinPlayer('Ana');
      const created = h.now;
      expect(h.ctx.alarm).toBe(created + 5000);
      h.now = created + 5000;
      await h.host.alarm();
      for (const ws of [host, ana.ws]) {
        expect(ws.closed).toMatchObject({ code: 1000, reason: 'room expired' });
        expect(ws.messages.at(-1)?.t).toBe('kicked');
      }
      expect(h.ctx.deleteAlls).toBe(1);
      expect(h.host.created).toBe(false);
    });

    it('room timers share the one alarm with the idle and lifetime deadlines', async () => {
      const base = {
        createdAt: 0,
        lastActiveAt: 0,
        config: guard({ idleTtlMs: 1000, maxRoomLifetimeMs: 10_000 }),
      };
      expect(planAlarm({ ...base, roomAlarmAt: null, connectedSockets: 1 })).toEqual({
        at: 10_000,
        reason: 'lifetime',
      });
      expect(planAlarm({ ...base, roomAlarmAt: null, connectedSockets: 0 })).toEqual({
        at: 1000,
        reason: 'idle',
      });
      expect(planAlarm({ ...base, roomAlarmAt: 500, connectedSockets: 0 })).toEqual({
        at: 500,
        reason: 'room',
      });
      expect(planAlarm({ ...base, roomAlarmAt: 5000, connectedSockets: 0 })).toEqual({
        at: 1000,
        reason: 'idle',
      });
      expect(planAlarm({ ...base, roomAlarmAt: 99_999, connectedSockets: 3 })).toEqual({
        at: 10_000,
        reason: 'lifetime',
      });
      const inputs = { ...base, roomAlarmAt: null, connectedSockets: 0 };
      expect(dueAction(inputs, 500)).toBe('room-timers');
      expect(dueAction(inputs, 1000)).toBe('idle-delete');
      expect(dueAction({ ...inputs, connectedSockets: 2 }, 1000)).toBe('room-timers');
      expect(dueAction({ ...inputs, connectedSockets: 2 }, 10_000)).toBe('expire');
    });
  });

  it('config overrides', () => {
    expect(resolveCostGuard()).toEqual(DEFAULT_COST_GUARD);
    expect(DEFAULT_COST_GUARD).toMatchObject({ maxRoomLifetimeMs: 7_200_000, idleTtlMs: 900_000 });
    expect(
      resolveCostGuard({
        MAX_ROOM_LIFETIME_MS: '60000',
        IDLE_TTL_MS: '5000',
        MAX_PLAYERS: '6',
        MAX_MESSAGES_PER_SECOND: '5',
      }),
    ).toEqual({
      maxRoomLifetimeMs: 60_000,
      idleTtlMs: 5000,
      maxPlayers: 6,
      maxMessagesPerSecond: 5,
    });
    // junk values keep the default instead of disabling the guard
    expect(
      resolveCostGuard({ IDLE_TTL_MS: '0', MAX_ROOM_LIFETIME_MS: 'soon', MAX_PLAYERS: '-3' }),
    ).toEqual(DEFAULT_COST_GUARD);
  });

  it('the message rate limit follows the config', async () => {
    const h = new Harness(undefined, guard({ maxMessagesPerSecond: 2 }));
    const token = await h.start();
    const host = await h.joinHost(token);
    for (let i = 0; i < 8; i++) await h.send(host, { v, t: 'lock', locked: i % 2 === 0 });
    expect(host.messages.some((m) => m.t === 'error' && m.code === 'RATE_LIMITED')).toBe(true);
  });
});
