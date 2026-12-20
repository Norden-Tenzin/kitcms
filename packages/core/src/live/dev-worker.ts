// The Worker that `vite dev` runs beside SvelteKit: only the rooms (started by ../vite/live-dev.ts).
// SvelteKit's Node process can't hold a Durable Object stub, so it calls the rooms over HTTP here, with a
// secret made up for this dev server.
import { liveFetch, type KitcmsLive } from './room';

export { KitcmsLive } from './room';

interface Env {
	KITCMS_LIVE: DurableObjectNamespace<KitcmsLive>;
	SECRET: string;
}

const METHODS = ['admit', 'place', 'kick', 'recolor'] as const;

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const socket = liveFetch(request, env);
		if (socket) return socket;
		if (request.headers.get('x-kitcms-live') !== env.SECRET) return new Response(null, { status: 404 });
		const { room, method, args } = (await request.json()) as { room: string; method: (typeof METHODS)[number]; args: unknown[] };
		if (!METHODS.includes(method)) return new Response(null, { status: 404 });
		// Called on the stub itself: on an RPC stub, `bind` would be a remote method too.
		const stub = env.KITCMS_LIVE.get(env.KITCMS_LIVE.idFromName(room)) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
		return Response.json({ value: (await stub[method]!(...args)) ?? null });
	},
};
