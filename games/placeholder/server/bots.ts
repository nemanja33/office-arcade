import type { BotPolicy, Ctx } from '@office-arcade/shared';
import { cannedAnswer, type PlaceholderState } from './state';
import type { PlaceholderIntent } from './view';

/** Bots answer with a canned line and vote at random among answers that are not their own. */
export function createPlaceholderBots(): BotPolicy<PlaceholderState, PlaceholderIntent> {
  return {
    decide(state: PlaceholderState, botId: string, ctx: Ctx): PlaceholderIntent | null {
      if (!state.participants.some((p) => p.id === botId) || state.gone.includes(botId))
        return null;
      if (state.phase === 'write') {
        if (Object.hasOwn(state.submitted, botId)) return null;
        return { kind: 'answer', text: cannedAnswer(ctx, Object.values(state.submitted)) };
      }
      if (state.phase === 'vote') {
        if (Object.hasOwn(state.votes, botId)) return null;
        const legal = state.answers.filter((a) => a.authorId !== botId);
        return legal.length === 0 ? null : { kind: 'vote', answerId: ctx.rng.pick(legal).id };
      }
      return null;
    },
  };
}
