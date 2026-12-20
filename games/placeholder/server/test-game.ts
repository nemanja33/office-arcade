import {
  createTestCtx,
  assertJsonRoundTrip,
  type Actor,
  type CtxPlayer,
  type Effect,
  type JsonValue,
  type ModerationResult,
  type TestCtx,
} from '@office-arcade/shared';
import { placeholderPlugin } from './plugin';
import type { PlaceholderState } from './state';
import type { PlaceholderIntent } from './view';

export const PLAYERS: readonly CtxPlayer[] = [
  { id: 'player-aaa', name: 'Zelda', isBot: false },
  { id: 'player-bbb', name: 'Quentin', isBot: false },
  { id: 'player-ccc', name: 'Ottilie', isBot: false },
];

export const [A, B, C] = PLAYERS.map((p) => p.id) as [string, string, string];

export const player = (id: string): Actor => ({ kind: 'player', id });

/** Drives the plugin the way the room will: applies each step and records every effect. */
export class TestGame {
  state: PlaceholderState;
  readonly effects: Effect[] = [];
  ctx: TestCtx;
  private readonly players: readonly CtxPlayer[];

  constructor(
    options: {
      players?: readonly CtxPlayer[];
      seed?: number;
      config?: Record<string, JsonValue>;
      moderate?: (text: string) => ModerationResult;
    } = {},
  ) {
    this.players = options.players ?? PLAYERS;
    this.ctx = createTestCtx({
      seed: options.seed ?? 7,
      now: 10_000,
      players: this.players,
      ...(options.moderate ? { moderate: options.moderate } : {}),
    });
    const init = placeholderPlugin.init({
      now: this.ctx.now,
      rng: this.ctx.rng,
      id: this.ctx.id,
      players: this.ctx.players,
      moderate: this.ctx.moderate,
      ...(options.config ? { config: options.config } : {}),
    });
    this.state = init.state;
    this.record(init.effects);
  }

  private record(effects: readonly Effect[]): void {
    this.effects.push(...effects);
  }

  private take(next: { state: PlaceholderState; effects: readonly Effect[] }): void {
    this.state = next.state;
    this.record(next.effects);
    assertJsonRoundTrip(this.state);
  }

  intent(actor: Actor, intent: PlaceholderIntent): void {
    this.take(placeholderPlugin.onIntent(this.state, actor, intent, this.ctx));
  }

  answer(id: string, text: string): void {
    this.intent(player(id), { kind: 'answer', text });
  }

  vote(id: string, answerId: string): void {
    this.intent(player(id), { kind: 'vote', answerId });
  }

  timer(timerId: string): void {
    this.take(placeholderPlugin.onTimer(this.state, timerId, this.ctx));
  }

  status(id: string, status: 'connected' | 'disconnected' | 'left'): void {
    const next = placeholderPlugin.onPlayerStatus?.(this.state, id, status, this.ctx);
    if (next) this.take(next);
  }

  /**
   * Simulates hibernation: the state comes back from JSON and the rng from its saved state number.
   * (Ids restart, which is fine: this game only asks for ids when the vote phase opens.)
   */
  hibernate(): void {
    this.state = JSON.parse(JSON.stringify(this.state)) as PlaceholderState;
    this.ctx = createTestCtx({
      seed: this.ctx.rng.state(),
      now: this.ctx.now,
      players: this.players,
    });
  }

  /** The vote-phase answer written by `authorId`. */
  answerOf(authorId: string): string {
    const found = this.state.answers.find((a) => a.authorId === authorId);
    if (!found) throw new Error(`no answer by ${authorId}`);
    return found.id;
  }

  get ends(): Extract<Effect, { type: 'end' }>[] {
    return this.effects.filter((e): e is Extract<Effect, { type: 'end' }> => e.type === 'end');
  }
}
