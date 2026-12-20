import {
  PROTOCOL_VERSION,
  assertJsonRoundTrip,
  createSeededRng,
  type Actor,
  type AnyGamePlugin,
  type ClientMessage,
  type Ctx,
  type Effect,
  type PlayerStatus,
  type Rng,
  type ServerMessage,
  type Step,
  type Viewer,
} from '@office-arcade/shared';
import { addBots, botsNeeded, humanCount, removeBots } from './bots';
import { commit, reject } from './lobby';
import { transition } from './phase';
import type { RoomEnv } from './room-env';
import {
  buildRoomView,
  makeResult,
  type Conn,
  type GameSlot,
  type Identity,
  type PlayerRecord,
  type RoomResult,
  type RoomState,
} from './room-state';
import { GAME_TIMER_PREFIX, cancelTimer, gameTimerId, nextDueAt, scheduleTimer } from './schedule';

/** A plugin that fails this many times in a row ends the game safely. */
export const MAX_PLUGIN_FAILURES = 3;

type GameMessage = Extract<
  ClientMessage,
  { t: 'start_game' | 'end_game' | 'back_to_lobby' | 'game' }
>;

// ---- plumbing ----

function buildCtx(state: RoomState, env: RoomEnv, rng: Rng): Ctx {
  return {
    now: env.clock.now(),
    rng,
    id: () => env.newId(),
    players: state.players.map((p) => ({ id: p.id, name: p.name, isBot: p.isBot })),
    moderate: (text) => {
      const checked = env.filter.checkText(text);
      return checked.ok ? { ok: true, text: checked.text } : { ok: false };
    },
  };
}

const isHost = (conn: Conn): boolean => conn.identity?.kind === 'host';

function actorOf(identity: Identity): Actor {
  return identity.kind === 'host' ? { kind: 'host' } : { kind: 'player', id: identity.id };
}

function viewerOf(identity: Identity): Viewer {
  return identity.kind === 'host' ? { kind: 'host' } : { kind: 'player', id: identity.id };
}

type Outcome<T = Step<unknown>> =
  { readonly ok: true; readonly value: T; readonly rngState: number } | { readonly ok: false };

/** Runs one plugin call with the game's saved rng. Never throws: a throw is a contained failure. */
function callWithRng<T>(
  state: RoomState,
  env: RoomEnv,
  game: GameSlot,
  call: (ctx: Ctx) => T,
  event: string,
): Outcome<T> {
  const rng = createSeededRng({ state: game.rngState });
  try {
    const value = call(buildCtx(state, env, rng));
    return { ok: true, value, rngState: rng.state() };
  } catch {
    // The error text could carry user data, so only the event and game id are logged.
    env.log?.({
      level: 'error',
      event,
      roomCode: state.code,
      gameId: game.id,
      code: 'PLUGIN_ERROR',
    });
    return { ok: false };
  }
}

/** Like `callWithRng` for handlers that return a `Step`; in debug mode the state must be JSON-safe. */
function callPlugin(
  state: RoomState,
  env: RoomEnv,
  _plugin: AnyGamePlugin,
  game: GameSlot,
  call: (ctx: Ctx) => Step<unknown>,
  event: string,
): Outcome {
  return callWithRng(
    state,
    env,
    game,
    (ctx) => {
      const step = call(ctx);
      if (env.debug) assertJsonRoundTrip(step.state);
      return step;
    },
    event,
  );
}

/** Ends the running game: scores are added to the room totals and the room moves to `results`. */
function finishGame(state: RoomState, scores: Readonly<Record<string, number>>): RoomState {
  const known = new Set(state.players.map((p) => p.id));
  const players: PlayerRecord[] = state.players.map((p) => {
    const add = Object.hasOwn(scores, p.id) ? (scores[p.id] ?? 0) : 0;
    return known.has(p.id) && Number.isFinite(add) ? { ...p, score: p.score + add } : p;
  });
  const timers = Object.fromEntries(
    Object.entries(state.timers).filter(([id]) => !id.startsWith(GAME_TIMER_PREFIX)),
  );
  const ended: RoomState = { ...state, players, timers, game: null };
  return ended.phase === 'playing' ? transition(ended, 'results') : ended;
}

function applyEffects(state: RoomState, effects: readonly Effect[]): RoomState {
  let current = state;
  for (const effect of effects) {
    if (current.game === null) break; // an earlier effect ended the game
    if (effect.type === 'schedule') {
      current = {
        ...current,
        timers: scheduleTimer(current.timers, gameTimerId(effect.timerId), effect.atMs),
      };
    } else if (effect.type === 'cancel') {
      current = { ...current, timers: cancelTimer(current.timers, gameTimerId(effect.timerId)) };
    } else {
      current = finishGame(current, effect.scores);
    }
  }
  return current;
}

/** Stores a successful step: new game state, saved rng, failures reset, effects applied. */
function commitStep(
  state: RoomState,
  game: GameSlot,
  outcome: Extract<Outcome, { ok: true }>,
): RoomState {
  const slot: GameSlot = {
    ...game,
    state: outcome.value.state,
    rngState: outcome.rngState,
    failures: 0,
  };
  return applyEffects({ ...state, game: slot }, outcome.value.effects);
}

/** Counts a plugin failure; the third in a row ends the game with the scores as they stand. */
function recordFailure(state: RoomState, game: GameSlot, env: RoomEnv): RoomState {
  const failures = game.failures + 1;
  if (failures >= MAX_PLUGIN_FAILURES) {
    env.log?.({
      level: 'error',
      event: 'game.aborted',
      roomCode: state.code,
      gameId: game.id,
      count: failures,
    });
    return finishGame(state, {});
  }
  return { ...state, game: { ...game, failures } };
}

// ---- messages ----

function handleStart(state: RoomState, conn: Conn, env: RoomEnv): RoomResult {
  if (!isHost(conn)) return reject(state, conn, 'FORBIDDEN', 'start_game');
  if (state.phase !== 'lobby') return reject(state, conn, 'PHASE', 'start_game');
  const plugin = state.selectedGameId === null ? undefined : env.registry.get(state.selectedGameId);
  if (!plugin) return reject(state, conn, 'INVALID', 'start_game');
  const { min, max } = plugin.manifest.players;
  const humans = humanCount(state);
  // Bots fill empty seats up to the minimum, but a game needs at least one human, and plugins
  // without a bot policy need real players.
  if (humans < 1 || humans > max || (humans < min && !plugin.bots)) {
    return reject(state, conn, 'INVALID', 'start_game');
  }
  const withBots = addBots(state, env, plugin.bots ? botsNeeded(humans, min, max) : 0);
  if (withBots.players.length < min) return reject(state, conn, 'INVALID', 'start_game');
  state = withBots;

  const rng = createSeededRng(env.rng.int(4_294_967_296));
  let step: Step<unknown>;
  try {
    step = plugin.init({ ...buildCtx(state, env, rng) });
    if (env.debug) assertJsonRoundTrip(step.state);
  } catch {
    env.log?.({
      level: 'error',
      event: 'game.init_failed',
      roomCode: state.code,
      gameId: plugin.manifest.id,
      code: 'PLUGIN_ERROR',
    });
    return reject(state, conn, 'INVALID', 'start_game');
  }
  const slot: GameSlot = {
    id: plugin.manifest.id,
    state: step.state,
    rngState: rng.state(),
    failures: 0,
  };
  const playing = transition({ ...state, game: slot }, 'playing');
  return commit(applyEffects(playing, step.effects), env);
}

function handleIntent(
  state: RoomState,
  conn: Conn,
  msg: Extract<GameMessage, { t: 'game' }>,
  env: RoomEnv,
): RoomResult {
  const game = state.game;
  if (state.phase !== 'playing' || game === null || conn.identity === null)
    return reject(state, conn, 'PHASE', 'game');
  const plugin = env.registry.get(game.id);
  if (!plugin) return reject(state, conn, 'INVALID', 'game');
  const parsed = plugin.intentSchema.safeParse(msg.intent);
  if (!parsed.success) return reject(state, conn, 'INVALID', 'game');

  // Identity comes from the connection; nothing in the message can name another player.
  const actor = actorOf(conn.identity);
  const outcome = callPlugin(
    state,
    env,
    plugin,
    game,
    (ctx) => plugin.onIntent(game.state, actor, parsed.data, ctx),
    'game.intent_failed',
  );
  if (!outcome.ok) {
    const failed = commit(recordFailure(state, game, env), env);
    return {
      ...failed,
      sends: [...failed.sends, { to: conn.id, msg: errorFor('INVALID', 'game') }],
    };
  }
  if (outcome.value.state === game.state && outcome.value.effects.length === 0) {
    // Rejected or no-op intent: nothing to tell anyone, but keep the rng position.
    return makeResult({ ...state, game: { ...game, rngState: outcome.rngState, failures: 0 } });
  }
  return commit(commitStep(state, game, outcome), env);
}

const errorFor = (code: 'INVALID' | 'PHASE' | 'FORBIDDEN', inType: string): ServerMessage => ({
  v: PROTOCOL_VERSION,
  t: 'error',
  code,
  in: inType,
});

/** Handles `start_game`, `end_game`, `back_to_lobby` and `game`. Never throws. */
export function handleGameMessage(
  state: RoomState,
  conn: Conn,
  msg: GameMessage,
  env: RoomEnv,
): RoomResult {
  switch (msg.t) {
    case 'start_game':
      return handleStart(state, conn, env);
    case 'game':
      return handleIntent(state, conn, msg, env);
    case 'end_game':
      if (!isHost(conn)) return reject(state, conn, 'FORBIDDEN', 'end_game');
      if (state.phase !== 'playing') return reject(state, conn, 'PHASE', 'end_game');
      return commit(finishGame(state, {}), env);
    case 'back_to_lobby':
      if (!isHost(conn)) return reject(state, conn, 'FORBIDDEN', 'back_to_lobby');
      if (state.phase !== 'results') return reject(state, conn, 'PHASE', 'back_to_lobby');
      return commit(transition(removeBots(state), 'lobby'), env);
  }
}

/** A `game:<timerId>` timer came due (the prefix is already removed). */
export function handleGameTimer(state: RoomState, timerId: string, env: RoomEnv): RoomResult {
  const game = state.game;
  const plugin = game === null ? undefined : env.registry.get(game.id);
  if (game === null || !plugin || state.phase !== 'playing') return makeResult(state);
  const outcome = callPlugin(
    state,
    env,
    plugin,
    game,
    (ctx) => plugin.onTimer(game.state, timerId, ctx),
    'game.timer_failed',
  );
  if (!outcome.ok) return commit(recordFailure(state, game, env), env);
  if (outcome.value.state === game.state && outcome.value.effects.length === 0) {
    return makeResult({ ...state, game: { ...game, rngState: outcome.rngState, failures: 0 } });
  }
  return commit(commitStep(state, game, outcome), env);
}

// ---- hooks used by room.ts around every result ----

type Change = { readonly playerId: string; readonly status: PlayerStatus };

function statusChanges(before: RoomState, after: RoomState): Change[] {
  const changes: Change[] = [];
  for (const old of before.players) {
    const now = after.players.find((p) => p.id === old.id);
    if (!now) changes.push({ playerId: old.id, status: 'left' });
    else if (old.connected !== now.connected) {
      changes.push({ playerId: old.id, status: now.connected ? 'connected' : 'disconnected' });
    }
  }
  return changes;
}

/**
 * Tells the running game about players who connected, disconnected or left (kicked or seat
 * expired) as a result of this operation.
 */
export function applyPlayerStatusHooks(
  before: RoomState,
  result: RoomResult,
  env: RoomEnv,
): RoomResult {
  let current = result.state;
  if (current.game === null || current.phase !== 'playing') return result;

  for (const { playerId, status } of statusChanges(before, current)) {
    const game = current.game;
    if (game === null) break; // the game ended while handling an earlier change
    const plugin = env.registry.get(game.id);
    if (!plugin?.onPlayerStatus) continue;
    const handler = plugin.onPlayerStatus.bind(plugin);
    const outcome = callPlugin(
      current,
      env,
      plugin,
      game,
      (ctx) => handler(game.state, playerId, status, ctx),
      'game.status_failed',
    );
    current = outcome.ok ? commitStep(current, game, outcome) : recordFailure(current, game, env);
  }
  current = driveBots(current, env);
  if (current === result.state) return result;
  return { ...result, state: current, alarmAt: nextDueAt(current.timers) };
}

/**
 * Lets every bot act until none has anything to do. Bots act immediately (no human-like delay).
 * A faulty policy that always returns an intent is stopped after `players.max * 4` actions.
 */
export function driveBots(state: RoomState, env: RoomEnv): RoomState {
  let current = state;
  const plugin = current.game === null ? undefined : env.registry.get(current.game.id);
  if (!plugin?.bots || !current.game) return current;
  const policy = plugin.bots;
  const cap = plugin.manifest.players.max * 4;
  let actions = 0;

  for (;;) {
    let progressed = false;
    for (const bot of current.players.filter((p) => p.isBot)) {
      const game = current.game;
      if (game === null || current.phase !== 'playing') return current;
      const decided = callWithRng(
        current,
        env,
        game,
        (ctx) => policy.decide(game.state, bot.id, ctx),
        'game.bot_failed',
      );
      if (!decided.ok) continue;
      current = { ...current, game: { ...game, rngState: decided.rngState } };
      if (decided.value === null) continue;

      if (actions >= cap) {
        env.log?.({
          level: 'warn',
          event: 'bots.loop_capped',
          roomCode: current.code,
          gameId: game.id,
          count: actions,
        });
        return current;
      }
      actions++;
      progressed = true;
      const parsed = plugin.intentSchema.safeParse(decided.value);
      const slot = current.game;
      if (!parsed.success || slot === null) continue;
      const intent: unknown = parsed.data;
      const outcome = callPlugin(
        current,
        env,
        plugin,
        slot,
        (ctx) => plugin.onIntent(slot.state, { kind: 'player', id: bot.id }, intent, ctx),
        'game.bot_intent_failed',
      );
      current = outcome.ok ? commitStep(current, slot, outcome) : recordFailure(current, slot, env);
    }
    if (!progressed) return current;
  }
}

/**
 * Rewrites every outgoing `state` message from the final state: fresh seq and room view, and the
 * recipient's own game view. This is the only place a game view is attached, so it is also the
 * only path from game state to a client.
 */
export function attachGameViews(result: RoomResult, env: RoomEnv): RoomResult {
  const state = result.state;
  const room = buildRoomView(state, env.config.maxPlayers);
  const plugin = state.game === null ? undefined : env.registry.get(state.game.id);
  // One state message per recipient is enough: keep only the last of any duplicates.
  const lastStateIndex = new Map<string, number>();
  result.sends.forEach((send, i) => {
    if (send.msg.t === 'state') lastStateIndex.set(send.to, i);
  });
  const sends = result.sends.flatMap((send, i) => {
    if (send.msg.t !== 'state') return [send];
    if (lastStateIndex.get(send.to) !== i) return [];
    const bound = state.connections.find((c) => c.id === send.to);
    let game: Extract<ServerMessage, { t: 'state' }>['game'] = null;
    if (bound && state.game !== null && plugin) {
      try {
        game = {
          id: state.game.id,
          view: plugin.viewFor(state.game.state, viewerOf(bound.identity)),
        };
      } catch {
        env.log?.({
          level: 'error',
          event: 'game.view_failed',
          roomCode: state.code,
          gameId: state.game.id,
          code: 'PLUGIN_ERROR',
        });
      }
    }
    return [{ ...send, msg: { ...send.msg, seq: state.seq, room, game } }];
  });
  return { ...result, sends };
}
