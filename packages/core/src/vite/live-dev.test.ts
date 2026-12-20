// The room Worker that `vite dev` runs: the app's calls reach it, and the browser's socket does too.
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LIVE_PATH } from '../live/protocol';
import { liveDevPlugin } from './live-dev';

type Room = Record<'admit' | 'kick', (...args: unknown[]) => Promise<unknown>>;
const DEV = Symbol.for('kitcms.live.dev');
let server: ViteDevServer;

beforeAll(async () => {
	const root = path.resolve(import.meta.dirname, '../..');
	server = await createServer({ configFile: false, root, logLevel: 'silent', optimizeDeps: { noDiscovery: true }, server: { port: 0, host: '127.0.0.1' }, plugins: [liveDevPlugin()] });
	await server.listen();
}, 60_000);
afterAll(async () => {
	await server.close();
	delete (globalThis as Record<symbol, unknown>)[DEV];
});

/** Node's WebSocket can set the `Origin` a browser always sends. */
function open(port: number, ticket: string, origin: string): WebSocket {
	const Socket = WebSocket as unknown as new (url: string, init: { headers: Record<string, string> }) => WebSocket;
	return new Socket(`ws://127.0.0.1:${port}${LIVE_PATH}?ticket=${ticket}`, { headers: { origin } });
}
const next = (ws: WebSocket, type: 'message' | 'close' | 'error') =>
	new Promise<{ data?: unknown }>((resolve) => ws.addEventListener(type, (e) => resolve(e as { data?: unknown })));

it('admits someone, connects their socket and can close it', async () => {
	const rooms = (globalThis as Record<symbol, unknown>)[DEV] as { get(room: string): Room };
	const room = rooms.get('admin');
	const { port } = server.httpServer!.address() as { port: number };
	const ticket = (await room.admit({ person: { id: 'U1', name: 'Priya', color: '#228ba0' }, sees: {} })) as string;
	// Another website can't use it.
	await next(open(port, ticket, 'https://evil.example'), 'error');
	const ws = open(port, ticket, `http://127.0.0.1:${port}`);
	const hello = await next(ws, 'message');
	expect(JSON.parse(String(hello.data))).toMatchObject({ type: 'hello' });
	const closed = next(ws, 'close');
	await room.kick('U1');
	await closed;
}, 30_000);
