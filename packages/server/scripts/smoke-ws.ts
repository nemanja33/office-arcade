// Smoke test against a running server (`pnpm dev` for wrangler, or `dev:node`).
// Usage: tsx scripts/smoke-ws.ts [http://127.0.0.1:8787]
// Uses Node's built-in WebSocket; no dependencies.

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const wsBase = base.replace(/^http/, 'ws');

interface Frame {
  t: string;
  [key: string]: unknown;
}

function open(
  code: string,
): Promise<{ frames: Frame[]; send: (m: object) => void; close: () => void }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/ws/${code}`);
    const frames: Frame[] = [];
    ws.addEventListener('message', (e) => {
      frames.push(JSON.parse(String(e.data)) as Frame);
    });
    ws.addEventListener('error', () => reject(new Error('socket error')));
    ws.addEventListener('open', () =>
      resolve({ frames, send: (m) => ws.send(JSON.stringify(m)), close: () => ws.close() }),
    );
  });
}

async function waitFor(frames: Frame[], t: string, label: string): Promise<Frame> {
  for (let i = 0; i < 100; i++) {
    const found = frames.find((f) => f.t === t);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error(`${label}: no ${t} frame; got ${JSON.stringify(frames.map((f) => f.t))}`);
}

const res = await fetch(`${base}/api/rooms`, { method: 'POST' });
if (res.status !== 201) throw new Error(`create failed: HTTP ${res.status}`);
const room = (await res.json()) as { code: string; hostToken: string };
console.log('created room', room.code);

const host = await open(room.code);
host.send({ v: 1, t: 'join', role: 'host', token: room.hostToken });
console.log('host welcome:', JSON.stringify(await waitFor(host.frames, 'welcome', 'host')));

const players = [];
for (const name of ['Ana', 'Bea']) {
  const p = await open(room.code);
  p.send({ v: 1, t: 'join', role: 'player', name });
  console.log(
    `${name} welcome:`,
    JSON.stringify(await waitFor(p.frames, 'welcome', name)).replace(
      /"token":"[^"]*"/,
      '"token":"<redacted>"',
    ),
  );
  console.log(`${name} state:`, JSON.stringify(await waitFor(p.frames, 'state', name)));
  players.push(p);
}
await new Promise((r) => setTimeout(r, 150));
const lastState = [...host.frames].reverse().find((f) => f.t === 'state');
console.log('host sees state:', JSON.stringify(lastState));
const names = (lastState?.['room'] as { players: { name: string }[] }).players.map((p) => p.name);
if (names.join(',') !== 'Ana,Bea') throw new Error(`host sees ${names.join(',')}`);

// An unknown code must refuse the upgrade (HTTP 404), never create a room.
const refused = await new Promise<boolean>((resolve) => {
  const ws = new WebSocket(`${wsBase}/ws/ZZZZ`);
  ws.addEventListener('open', () => resolve(false));
  ws.addEventListener('error', () => resolve(true));
});
console.log('unknown code refused:', refused);
if (!refused) throw new Error('unknown code must be refused');

host.close();
for (const p of players) p.close();
console.log('smoke ok');
process.exit(0);
