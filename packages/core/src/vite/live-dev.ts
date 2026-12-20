/// <reference types="node" />
// Live editing under `vite dev`. SvelteKit runs in Node there, and neither Durable Objects nor WebSockets
// work through adapter-cloudflare's platform proxy. So this runs the production room class
// (../live/room.ts) in a local workerd, passes the browser's sockets to it, and tells the app how to call
// the rooms (`globalThis[LIVE_DEV]`, read by ../live/server.ts).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';

const LIVE_DEV = Symbol.for('kitcms.live.dev');
// Same value as in ../live/protocol.ts.
const LIVE_PATH = '/__kitcms/live';

const here = path.dirname(fileURLToPath(import.meta.url));

export function liveDevPlugin(): Plugin {
	return {
		name: 'kitcms:live-dev',
		apply: 'serve',
		async configureServer(server) {
			if (!server.httpServer) return; // middleware mode: no sockets
			const { root } = server.config;
			const dir = path.join(root, '.svelte-kit', 'kitcms');
			const config = path.join(dir, 'live-dev.json');
			const secret = crypto.randomUUID();
			fs.mkdirSync(dir, { recursive: true });
			fs.writeFileSync(
				config,
				JSON.stringify({
					name: 'kitcms-live-dev',
					// From src/vite (workspace) and from dist/vite (npm) alike.
					main: path.resolve(here, '../../src/live/dev-worker.ts'),
					compatibility_date: '2026-11-01',
					durable_objects: { bindings: [{ name: 'KITCMS_LIVE', class_name: 'KitcmsLive' }] },
					migrations: [{ tag: 'v1', new_sqlite_classes: ['KitcmsLive'] }],
				}),
			);
			// The app's own wrangler.
			const wranglerPath = createRequire(path.join(root, 'package.json')).resolve('wrangler');
			const wrangler = (await import(pathToFileURL(wranglerPath).href)) as typeof import('wrangler');
			const worker = await wrangler.unstable_startWorker({
				config,
				bindings: { SECRET: { type: 'plain_text', value: secret } },
				dev: { persist: false, logLevel: 'error', watch: false, inspector: false, server: { hostname: '127.0.0.1', port: 0 } },
			});
			const url = await worker.url;

			const call = async (room: string, method: string, args: unknown[]) => {
				const res = await fetch(url, { method: 'POST', headers: { 'x-kitcms-live': secret }, body: JSON.stringify({ room, method, args }) });
				if (!res.ok) throw new Error(`kitcms: the live editing dev Worker answered ${res.status}`);
				return ((await res.json()) as { value: unknown }).value;
			};
			(globalThis as Record<symbol, unknown>)[LIVE_DEV] = {
				idFromName: (room: string) => room,
				get: (room: string) =>
					Object.fromEntries(
						['admit', 'place', 'kick', 'recolor'].map((method) => [method, (...args: unknown[]) => call(room, method, args)]),
					),
			};

			server.httpServer.on('upgrade', (req, socket, head) => {
				if (!req.url?.split('?')[0]!.endsWith(LIVE_PATH)) return; // Vite's own HMR socket
				const upstream = net.connect(Number(url.port), url.hostname, () => {
					let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
					for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
					upstream.write(`${raw}\r\n`);
					if (head.length > 0) upstream.write(head);
					upstream.pipe(socket).pipe(upstream);
				});
				upstream.on('error', () => socket.destroy());
				socket.on('error', () => upstream.destroy());
			});
			server.httpServer.once('close', () => void worker.dispose());
		},
	};
}
