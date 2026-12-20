import { CREATE_ROOM_PATH, RoomCodeSchema, type CreateRoomResponse } from '@office-arcade/shared';
import type { Rng } from '@office-arcade/shared';
import { generateRoomCode } from '../../lib/room-code';
import type { IpLimiter } from './ip-limiter';
import type { WorkerEnv } from './env';

export interface WorkerDeps {
  readonly rooms: WorkerEnv['ROOMS'];
  readonly limiter: IpLimiter;
  readonly rng: Rng;
  readonly isBlockedCode: (code: string) => boolean;
}

const MAX_CREATE_ATTEMPTS = 5;
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const ipOf = (request: Request): string => request.headers.get('cf-connecting-ip') ?? 'unknown';

/** All routing, separated from the runtime so tests can call it with fakes. */
export async function handleWorkerRequest(request: Request, deps: WorkerDeps): Promise<Response> {
  const url = new URL(request.url);
  const ip = ipOf(request);

  if (url.pathname === CREATE_ROOM_PATH) {
    if (request.method !== 'POST') return json(405, { error: 'INVALID' });
    if (!(await deps.limiter.allow(`create:${ip}`))) return json(429, { error: 'RATE_LIMITED' });
    for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt++) {
      const code = generateRoomCode(deps.rng, () => false, deps.isBlockedCode);
      // The Room object is the authority on whether a code is taken; a taken code answers null.
      const created = await deps.rooms.getByName(code).create(code);
      if (created !== null)
        return json(201, { code, hostToken: created.hostToken } satisfies CreateRoomResponse);
    }
    return json(503, { error: 'INVALID' });
  }

  const match = /^\/ws\/([^/]+)$/.exec(url.pathname);
  if (match?.[1] !== undefined) {
    if (request.headers.get('Upgrade') !== 'websocket')
      return new Response('Expected a WebSocket', { status: 426 });
    const code = RoomCodeSchema.safeParse(decodeURIComponent(match[1]));
    // A malformed code never reaches a Durable Object (that would create a billable object for nothing).
    if (!code.success)
      return (await deps.limiter.allow(`scan:${ip}`))
        ? new Response(null, { status: 404 })
        : json(429, { error: 'RATE_LIMITED' });
    const response = await deps.rooms.getByName(code.data).fetch(request);
    if (response.status === 404 && !(await deps.limiter.allow(`scan:${ip}`)))
      return json(429, { error: 'RATE_LIMITED' });
    return response;
  }
  return json(404, { error: 'NOT_FOUND' });
}
