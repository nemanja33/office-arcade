import { describe, expect, it } from 'vitest';
import { assertJsonRoundTrip, PROTOCOL_VERSION } from '@office-arcade/shared';
import { handleAlarm } from './room';
import {
  cancelTimer,
  dueTimerIds,
  gameTimerId,
  nextDueAt,
  scheduleTimer,
  seatTimerId,
} from './schedule';
import { TestSession, join } from './test-session';

const v = PROTOCOL_VERSION;

describe('timer helpers', () => {
  it('schedule, cancel and find the next due time without mutating', () => {
    const empty = {};
    const a = scheduleTimer(empty, 'a', 50);
    const b = scheduleTimer(a, 'b', 20);
    expect(empty).toEqual({});
    expect(a).toEqual({ a: 50 });
    expect(nextDueAt(b)).toBe(20);
    expect(nextDueAt({})).toBeNull();
    expect(cancelTimer(b, 'b')).toEqual({ a: 50 });
    expect(cancelTimer(b, 'zzz')).toBe(b);
    expect(scheduleTimer(b, 'b', 99)).toEqual({ a: 50, b: 99 });
  });

  it('orders due timers by time then id and skips future ones', () => {
    const timers = { z: 10, a: 10, m: 5, later: 100 };
    expect(dueTimerIds(timers, 10)).toEqual(['m', 'a', 'z']);
    expect(dueTimerIds(timers, 4)).toEqual([]);
  });

  it('namespaces ids', () => {
    expect(seatTimerId('p1')).toBe('room:seat:p1');
    expect(gameTimerId('write')).toBe('game:write');
  });

  it('survives hostile timer ids', () => {
    const t = scheduleTimer({}, '__proto__', 5);
    expect(nextDueAt(t)).toBe(5);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});

describe('room timers', () => {
  const setup = () => {
    const s = new TestSession();
    s.joinHost('h');
    const a = s.joinPlayer('a', 'Ana');
    const b = s.joinPlayer('b', 'Bo');
    return { s, a, b };
  };

  it('seat expiry', () => {
    const { s, a, b } = setup();
    const r = s.disconnect('a');
    const hold = s.env.config.seatHoldMs;
    expect(r.alarmAt).toBe(s.env.clock.now() + hold);
    expect(s.state.timers[seatTimerId(a.playerId)]).toBe(1000 + hold);

    // too early: nothing happens
    const early = s.alarm(1000 + hold - 1);
    expect(early.state.players).toHaveLength(2);
    expect(early.alarmAt).toBe(1000 + hold);

    const fired = s.alarm(1000 + hold);
    expect(s.state.players.map((p) => p.id)).toEqual([b.playerId]);
    expect(fired.alarmAt).toBeNull();
    const view = s.last('h');
    expect(view?.t === 'state' && view.room.players.map((p) => p.id)).toEqual([b.playerId]);
    expect(view?.t === 'state' && view.seq).toBe(s.state.seq);
    // the player's token no longer works
    s.open('late');
    s.send('late', join('x', a.token));
    expect(s.errorCode('late')).toBe('NOT_FOUND');
  });

  it('reconnect cancels expiry', () => {
    const { s, a } = setup();
    s.disconnect('a');
    expect(s.state.timers[seatTimerId(a.playerId)]).toBeDefined();
    s.open('a2');
    const r = s.send('a2', join('', a.token));
    expect(s.state.timers).toEqual({});
    expect(r.alarmAt).toBeNull();
    const later = s.alarm(1000 + s.env.config.seatHoldMs * 2);
    expect(later.state.players).toHaveLength(2);
    expect(later.state.players.find((p) => p.id === a.playerId)?.connected).toBe(true);
  });

  it('a kick cancels the seat timer and host disconnect sets none', () => {
    const { s, a } = setup();
    s.disconnect('a');
    s.send('h', { v, t: 'kick', playerId: a.playerId });
    expect(s.state.timers).toEqual({});
    s.disconnect('h');
    expect(s.state.timers).toEqual({});
    expect(s.state.hostConnected).toBe(false);
  });

  it('alarmAt tracks earliest', () => {
    const { s, a, b } = setup();
    expect(s.state.timers).toEqual({});
    expect(handleAlarm(s.state, 5000, s.env).alarmAt).toBeNull();
    s.clock.set(1000);
    expect(s.disconnect('a').alarmAt).toBe(61_000);
    s.clock.set(5000);
    expect(s.disconnect('b').alarmAt).toBe(61_000);
    expect(s.state.timers[seatTimerId(b.playerId)]).toBe(65_000);
    // every operation reports it
    s.open('a2');
    expect(s.send('a2', join('', a.token)).alarmAt).toBe(65_000);
    expect(s.send('h', { v, t: 'lock', locked: true }).alarmAt).toBe(65_000);
    expect(s.send('a2', { v, t: 'kick', playerId: 'x' }).alarmAt).toBe(65_000);
  });

  it('fires all due', () => {
    const { s, a, b } = setup();
    s.clock.set(1000);
    s.disconnect('a');
    s.clock.set(2000);
    s.disconnect('b');
    const seqBefore = s.state.seq;
    const r = s.alarm(100_000);
    expect(r.state.players).toEqual([]);
    expect(r.alarmAt).toBeNull();
    expect(r.state.timers).toEqual({});
    // one broadcast for the batch
    expect(r.state.seq).toBe(seqBefore + 1);
    expect(a.playerId).not.toBe(b.playerId);
  });

  it('due game timers go to onGameTimer in due-time order, then are gone', () => {
    const fired: string[] = [];
    const s = new TestSession({
      onGameTimer: (state, id) => {
        fired.push(id);
        return { state, sends: [], close: [], alarmAt: null };
      },
    });
    s.state = {
      ...s.state,
      timers: { 'game:second': 20, 'game:first': 10, 'game:future': 500 },
    };
    const r = s.alarm(30);
    expect(fired).toEqual(['first', 'second']);
    expect(r.state.timers).toEqual({ 'game:future': 500 });
    expect(r.alarmAt).toBe(500);
  });

  it('due game timers without a handler, and unknown timers, are dropped harmlessly', () => {
    const s = new TestSession();
    s.state = { ...s.state, timers: { 'game:x': 1, 'weird:thing': 1, 'room:seat:ghost': 1 } };
    const r = s.alarm(10);
    expect(r.state.timers).toEqual({});
    expect(r.alarmAt).toBeNull();
    expect(r.sends).toEqual([]);
  });

  it('a seat timer for a player who is connected again does nothing', () => {
    const { s, a } = setup();
    s.state = { ...s.state, timers: { [seatTimerId(a.playerId)]: 5 } };
    const seq = s.state.seq;
    const r = s.alarm(10);
    expect(r.state.players).toHaveLength(2);
    expect(r.state.seq).toBe(seq);
  });

  it('is idempotent when nothing is due', () => {
    const { s } = setup();
    s.disconnect('a');
    const before = s.state;
    const r = handleAlarm(before, 1001, s.env);
    expect(r.state).toBe(before);
    expect(r.sends).toEqual([]);
    expect(r.alarmAt).toBe(61_000);
  });

  it('timers round trip', () => {
    const { s, a } = setup();
    s.disconnect('a');
    assertJsonRoundTrip(s.state);
    const restored = JSON.parse(JSON.stringify(s.state)) as typeof s.state;
    const direct = handleAlarm(s.state, 61_000, s.env);
    const viaJson = handleAlarm(restored, 61_000, s.env);
    expect(viaJson).toEqual(direct);
    expect(viaJson.state.players.some((p) => p.id === a.playerId)).toBe(false);
  });
});
