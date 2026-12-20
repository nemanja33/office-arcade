// Proves a room survives a `wrangler dev` restart.
//   tsx scripts/smoke-persist.ts create <file> [base]   creates a room, joins a player, saves code+token to <file>
//   tsx scripts/smoke-persist.ts rejoin <file> [base]   reconnects with the saved token and prints the room
import { readFileSync, writeFileSync } from 'node:fs';

const [mode, file, baseArg] = process.argv.slice(2);
if ((mode !== 'create' && mode !== 'rejoin') || file === undefined) {
  console.error('usage: smoke-persist.ts create|rejoin <file> [base]');
  process.exit(2);
}
const base = baseArg ?? 'http://127.0.0.1:8787';
const wsBase = base.replace(/^http/, 'ws');

interface Frame {
  t: string;
  [key: string]: unknown;
}

function join(code: string, message: object): Promise<Frame[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/ws/${code}`);
    const frames: Frame[] = [];
    ws.addEventListener('message', (e) => frames.push(JSON.parse(String(e.data)) as Frame));
    ws.addEventListener('error', () => reject(new Error('socket refused')));
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify(message));
      setTimeout(() => {
        ws.close();
        resolve(frames);
      }, 500);
    });
  });
}

if (mode === 'create') {
  const res = await fetch(`${base}/api/rooms`, { method: 'POST' });
  const room = (await res.json()) as { code: string; hostToken: string };
  const frames = await join(room.code, { v: 1, t: 'join', role: 'player', name: 'Persisted Pat' });
  const welcome = frames.find((f) => f.t === 'welcome');
  const token = welcome?.['token'] as string | undefined;
  if (!token) throw new Error('no token');
  writeFileSync(file, JSON.stringify({ code: room.code, token }));
  console.log('created', room.code, 'and joined as Persisted Pat');
} else {
  const saved = JSON.parse(readFileSync(file, 'utf8')) as { code: string; token: string };
  const frames = await join(saved.code, { v: 1, t: 'join', role: 'player', token: saved.token });
  const state = frames.find((f) => f.t === 'state');
  console.log('rejoined', saved.code, JSON.stringify(state?.['room']));
  const players = (state?.['room'] as { players: { name: string }[] } | undefined)?.players ?? [];
  if (!players.some((p) => p.name === 'Persisted Pat'))
    throw new Error('room did not survive the restart');
  console.log('persistence ok');
}
process.exit(0);
