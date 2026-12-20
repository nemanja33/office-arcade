import { z } from 'zod';
import {
  GAME_MANIFESTS,
  type Actor,
  type Ctx,
  type Effect,
  type GamePlugin,
  type InitCtx,
  type PlayerStatus,
  type Step,
  type Viewer,
} from '@office-arcade/shared';
import { createPlaceholderBots } from './bots';
import { PROMPTS } from './prompts';
import {
  DEFAULT_VOTE_MS,
  DEFAULT_WRITE_MS,
  MAX_ANSWER_LENGTH,
  activeParticipants,
  cannedAnswer,
  isParticipant,
  readMs,
  timerIdFor,
  type Answer,
  type PlaceholderState,
} from './state';
import type { PlaceholderIntent, PlaceholderView } from './view';

const manifest = GAME_MANIFESTS.find((m) => m.id === 'placeholder');
if (!manifest) throw new Error('placeholder manifest is missing from @office-arcade/shared');

export const placeholderIntentSchema: z.ZodType<PlaceholderIntent> = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('answer'), text: z.string().max(400) }),
  z.strictObject({ kind: z.literal('vote'), answerId: z.string().min(1).max(64) }),
]);

const unchanged = (state: PlaceholderState): Step<PlaceholderState> => ({ state, effects: [] });
const step = (
  state: PlaceholderState,
  effects: readonly Effect[] = [],
): Step<PlaceholderState> => ({
  state,
  effects,
});

const playerOf = (actor: Actor): string | null => (actor.kind === 'player' ? actor.id : null);

// ---- phase changes ----

function startVote(state: PlaceholderState, ctx: Ctx): Step<PlaceholderState> {
  // Answers get ids only after shuffling, so neither order nor id leaks who wrote what.
  const entries = ctx.rng.shuffle(Object.entries(state.submitted));
  const answers: Answer[] = entries.map(([authorId, text]) => ({ id: ctx.id(), authorId, text }));
  const deadlineAt = ctx.now + state.voteMs;
  return step({ ...state, phase: 'vote', answers, submitted: {}, deadlineAt }, [
    { type: 'cancel', timerId: timerIdFor('write', state.round) },
    { type: 'schedule', timerId: timerIdFor('vote', state.round), atMs: deadlineAt },
  ]);
}

function finish(state: PlaceholderState): Step<PlaceholderState> {
  const points: Record<string, number> = Object.fromEntries(
    state.participants.map((p) => [p.id, 0]),
  );
  const counts = new Map<string, number>();
  for (const answerId of Object.values(state.votes))
    counts.set(answerId, (counts.get(answerId) ?? 0) + 1);
  for (const answer of state.answers)
    points[answer.authorId] = (points[answer.authorId] ?? 0) + (counts.get(answer.id) ?? 0);
  // Bonus: exactly one answer was picked by every participant except its own author.
  const unanimous = state.answers.filter(
    (a) => (counts.get(a.id) ?? 0) === state.participants.length - 1,
  );
  const winner = unanimous.length === 1 ? unanimous[0] : undefined;
  if (winner && state.participants.length >= 3)
    points[winner.authorId] = (points[winner.authorId] ?? 0) + 1;
  return step({ ...state, phase: 'results', scores: points, deadlineAt: null }, [
    { type: 'cancel', timerId: timerIdFor('vote', state.round) },
    { type: 'end', scores: points },
  ]);
}

const allSubmitted = (state: PlaceholderState): boolean =>
  activeParticipants(state).every((p) => Object.hasOwn(state.submitted, p.id));

const allVoted = (state: PlaceholderState): boolean =>
  activeParticipants(state).every((p) => Object.hasOwn(state.votes, p.id));

/** Fills in a canned answer for every participant who has none yet. */
function fillMissing(state: PlaceholderState, ctx: Ctx): PlaceholderState {
  const submitted: Record<string, string> = { ...state.submitted };
  for (const p of state.participants) {
    if (!Object.hasOwn(submitted, p.id))
      submitted[p.id] = cannedAnswer(ctx, Object.values(submitted));
  }
  return { ...state, submitted };
}

// ---- plugin ----

function init(ctx: InitCtx): Step<PlaceholderState> {
  const participants = ctx.players.map((p) => ({ id: p.id, name: p.name, isBot: p.isBot }));
  const writeMs = readMs(ctx, 'writeMs', DEFAULT_WRITE_MS);
  const voteMs = readMs(ctx, 'voteMs', DEFAULT_VOTE_MS);
  const deadlineAt = ctx.now + writeMs;
  const round = 1;
  return step(
    {
      phase: 'write',
      round,
      prompt: ctx.rng.pick(PROMPTS),
      participants,
      gone: [],
      voteMs,
      deadlineAt,
      submitted: {},
      answers: [],
      votes: {},
      scores: {},
    },
    [{ type: 'schedule', timerId: timerIdFor('write', round), atMs: deadlineAt }],
  );
}

function onIntent(
  state: PlaceholderState,
  actor: Actor,
  intent: PlaceholderIntent,
  ctx: Ctx,
): Step<PlaceholderState> {
  const me = playerOf(actor);
  if (me === null || !isParticipant(state, me) || state.gone.includes(me)) return unchanged(state);

  if (intent.kind === 'answer') {
    if (state.phase !== 'write' || Object.hasOwn(state.submitted, me)) return unchanged(state);
    const moderated = ctx.moderate(intent.text);
    if (!moderated.ok) return unchanged(state);
    const text = moderated.text.trim();
    if (text.length === 0 || [...text].length > MAX_ANSWER_LENGTH) return unchanged(state);
    const next = { ...state, submitted: { ...state.submitted, [me]: text } };
    return allSubmitted(next) ? startVote(next, ctx) : step(next);
  }

  if (state.phase !== 'vote') return unchanged(state);
  const target = state.answers.find((a) => a.id === intent.answerId);
  if (!target || target.authorId === me) return unchanged(state);
  // Changing a vote replaces it, so a voter never counts twice.
  const next = { ...state, votes: { ...state.votes, [me]: target.id } };
  return allVoted(next) ? finish(next) : step(next);
}

function onTimer(state: PlaceholderState, timerId: string, ctx: Ctx): Step<PlaceholderState> {
  // Timer ids include phase and round, so a late timer for an earlier phase is ignored.
  if (state.phase === 'write' && timerId === timerIdFor('write', state.round)) {
    return startVote(fillMissing(state, ctx), ctx);
  }
  if (state.phase === 'vote' && timerId === timerIdFor('vote', state.round)) return finish(state);
  return unchanged(state);
}

function onPlayerStatus(
  state: PlaceholderState,
  playerId: string,
  status: PlayerStatus,
  ctx: Ctx,
): Step<PlaceholderState> {
  if (!isParticipant(state, playerId) || state.phase === 'results') return unchanged(state);
  if (status === 'connected') return unchanged(state);

  let next = state;
  if (status === 'left' && !state.gone.includes(playerId))
    next = { ...next, gone: [...next.gone, playerId] };

  if (next.phase === 'write') {
    if (!Object.hasOwn(next.submitted, playerId)) {
      next = {
        ...next,
        submitted: {
          ...next.submitted,
          [playerId]: cannedAnswer(ctx, Object.values(next.submitted)),
        },
      };
    }
    return allSubmitted(next) ? startVote(next, ctx) : step(next);
  }
  // Vote phase: only a player who left stops holding the vote up.
  if (status === 'left') return allVoted(next) ? finish(next) : step(next);
  return unchanged(state);
}

function viewFor(state: PlaceholderState, viewer: Viewer): PlaceholderView {
  const me = viewer.kind === 'player' ? viewer.id : null;
  const results = state.phase === 'results';
  const nameOf = (id: string): string => state.participants.find((p) => p.id === id)?.name ?? '';
  const counts = new Map<string, number>();
  for (const answerId of Object.values(state.votes))
    counts.set(answerId, (counts.get(answerId) ?? 0) + 1);
  const own = me === null ? undefined : state.answers.find((a) => a.authorId === me);

  return {
    phase: state.phase,
    prompt: state.prompt,
    deadlineAt: state.deadlineAt,
    participantCount: state.participants.length,
    submittedCount:
      state.phase === 'write' ? Object.keys(state.submitted).length : state.participants.length,
    votedCount: Object.keys(state.votes).length,
    mySubmitted: me !== null && (state.phase !== 'write' || Object.hasOwn(state.submitted, me)),
    myAnswerId: own?.id ?? null,
    myVote:
      me !== null && Object.hasOwn(state.votes, me) && state.phase === 'vote'
        ? (state.votes[me] ?? null)
        : null,
    answers: state.answers.map((a) => ({
      id: a.id,
      text: a.text,
      author: results ? { id: a.authorId, name: nameOf(a.authorId) } : null,
      votes: results ? (counts.get(a.id) ?? 0) : null,
    })),
    scores: results
      ? state.participants.map((p) => ({ id: p.id, name: p.name, points: state.scores[p.id] ?? 0 }))
      : [],
  };
}

export const placeholderPlugin: GamePlugin<PlaceholderState, PlaceholderIntent, PlaceholderView> = {
  manifest,
  intentSchema: placeholderIntentSchema,
  init,
  onIntent,
  onTimer,
  onPlayerStatus,
  viewFor,
  bots: createPlaceholderBots(),
};
