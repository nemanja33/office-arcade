import { createNodeServer } from './server';

const port = Number(process.env['PORT'] ?? 8788);
const corsOrigin = process.env['CORS_ORIGIN'];
const server = createNodeServer({
  port,
  host: process.env['HOST'] ?? '127.0.0.1',
  trustProxy: process.env['TRUST_PROXY'] === '1',
  ...(corsOrigin === undefined ? {} : { corsOrigin }),
});

const bound = await server.listen();
process.stdout.write(
  `Office Arcade node server: http://127.0.0.1:${bound}  (POST /api/rooms, ws /ws/:code)\n`,
);

const shutdown = (): void => {
  void server.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
