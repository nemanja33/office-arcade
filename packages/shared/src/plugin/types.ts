import type { z } from 'zod';
import type { JsonValue } from './json';

/** Seeded random numbers whose whole state is one number, so it survives hibernation. */
export interface Rng {
  /** A float in [0, 1). */
  next(): number;
  /** An integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
  /** Returns a new shuffled array; the input is not changed. */
  shuffle<T>(items: readonly T[]): T[];
  /** The current generator state, for persistence. */
  state(): number;
}

/** Who sent an intent. The server fills this in; clients never name themselves. */
export type Actor = { readonly kind: 'host' } | { readonly kind: 'player'; readonly id: string };

/** Who a view is built for. */
export type Viewer =
  | { readonly kind: 'host' }
  | { readonly kind: 'player'; readonly id: string }
  | { readonly kind: 'audience' };

export type PlayerStatus = 'connected' | 'disconnected' | 'left';

export interface CtxPlayer {
  readonly id: string;
  readonly name: string;
  readonly isBot: boolean;
}

export type ModerationResult =
  { readonly ok: true; readonly text: string } | { readonly ok: false };

/** Everything a game may know about the outside world. Games use this, never the wall clock or unseeded randomness. */
export interface Ctx {
  /** Epoch milliseconds from the room's injectable clock. */
  readonly now: number;
  readonly rng: Rng;
  /** A new id, unique within the room. */
  id(): string;
  readonly players: readonly CtxPlayer[];
  /** Normalizes and filters user text. Store or show only the returned text. */
  moderate(text: string): ModerationResult;
}

export interface InitCtx extends Ctx {
  readonly config?: Readonly<Record<string, JsonValue>>;
}

/** Side effects a game asks for. The room carries them out; games never touch alarms or storage. */
export type Effect =
  | { readonly type: 'schedule'; readonly timerId: string; readonly atMs: number }
  | { readonly type: 'cancel'; readonly timerId: string }
  /** Game over: scores are added to the room totals and the room moves to `results`. */
  | { readonly type: 'end'; readonly scores: Readonly<Record<string, number>> };

/** What every handler returns: the next state plus the effects to carry out. */
export interface Step<S> {
  readonly state: S;
  readonly effects: readonly Effect[];
}

export interface BotPolicy<S, I> {
  /** The intent this bot sends now, or null to do nothing. */
  decide(state: S, botId: string, ctx: Ctx): I | null;
}

export interface GameTheme {
  readonly bg: string;
  readonly surface: string;
  readonly ink: string;
  readonly accent: string;
  readonly accent2: string;
  readonly fontDisplay: string;
}

/** Plain data shared by the server registry and the web registry. No UI imports. */
export interface GameManifest {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  readonly players: { readonly min: number; readonly max: number };
  /** True for fixed-rate games; ticking rooms cannot hibernate. */
  readonly tick: boolean;
  /** True if players type free text (the room applies moderation). */
  readonly needsText: boolean;
  readonly theme: GameTheme;
}

/**
 * A game's rules. S is the state (plain JSON), I the intent, V the view sent to a viewer.
 * Handlers are method signatures so a plugin of any S/I/V fits `AnyGamePlugin` without `any`.
 */
export interface GamePlugin<S, I, V> {
  readonly manifest: GameManifest;
  /** The room validates the opaque `game` intent with this before the plugin sees it. */
  readonly intentSchema: z.ZodType<I>;
  init(ctx: InitCtx): Step<S>;
  /** Validate everything: phase, actor, target. Return the unchanged state to ignore an intent. */
  onIntent(state: S, actor: Actor, intent: I, ctx: Ctx): Step<S>;
  onTimer(state: S, timerId: string, ctx: Ctx): Step<S>;
  /** Fixed-rate games only. */
  onTick?(state: S, dtMs: number, ctx: Ctx): Step<S>;
  onPlayerStatus?(state: S, playerId: string, status: PlayerStatus, ctx: Ctx): Step<S>;
  /** The only path from state to a client. Remove hidden information here. */
  viewFor(state: S, viewer: Viewer): V;
  readonly bots?: BotPolicy<S, I>;
}

/** A plugin with its type parameters erased, for registries that hold many games. */
export type AnyGamePlugin = GamePlugin<unknown, unknown, unknown>;

/** Identity helper that checks a plugin against the interface and keeps inference. */
export function defineGamePlugin<S, I, V>(plugin: GamePlugin<S, I, V>): GamePlugin<S, I, V> {
  return plugin;
}

/** Erases the type parameters. Safe because the room only passes state it got from the same plugin. */
export function eraseGamePlugin<S, I, V>(plugin: GamePlugin<S, I, V>): AnyGamePlugin {
  return plugin as AnyGamePlugin;
}
