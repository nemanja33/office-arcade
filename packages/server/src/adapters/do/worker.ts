import { createSystemRng } from '../../lib/system-rng';
import { createTextFilter } from '../../lib/text-filter';
import type { WorkerEnv } from './env';
import { createBindingLimiter } from './ip-limiter';
import { handleWorkerRequest } from './router';

export { Room } from './room-durable-object';

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const filter = createTextFilter();
    return handleWorkerRequest(request, {
      rooms: env.ROOMS,
      limiter: createBindingLimiter(env.IP_LIMITER),
      rng: createSystemRng(),
      isBlockedCode: (c) => filter.isBlockedWord(c),
    });
  },
};
