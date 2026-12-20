// The live editing room: one Durable Object for the whole admin. It knows nothing about the site's config
// and never touches D1: the kitcms Worker checks the session and access and admits a person with a
// single-use ticket (./server.ts), and saves go through the Local API as usual. The rules are in ./state.ts.
//
// Imports only `cloudflare:workers` and its own folder: the production build exports it from the Worker,
// and `vite dev` runs the same files in a local workerd (../vite/live-dev.ts).
import { DurableObject } from 'cloudflare:workers';
import { LIVE_PATH } from './protocol';
import { RoomState, SEAT_MS, type DocState, type Grant, type Seat } from './state';

export const LIVE_BINDING = 'KITCMS_LIVE';
export const LIVE_ROOM = 'admin';
const TICKET_MS = 30_000;
/** Typing is written to storage at most this often. The pending timer also keeps the room awake until then. */
const PERSIST_MS = 1_000;
/** More than the largest document D1 can store (2 MB a row). */
const MAX_MESSAGE = 4_000_000;

interface Ticket {
	grant: Grant;
	expires: number;
}

export class KitcmsLive extends DurableObject {
	private readonly state: RoomState;
	/** What storage holds, as JSON. */
	private readonly written = new Map<string, string>();
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(ctx: DurableObjectState, env: never) {
		super(ctx, env);
		// Answered without waking the room. The admin uses it to notice a dead connection.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
		const seats = new Map<string, Seat>();
		const docs = new Map<string, DocState>();
		this.state = new RoomState(seats, docs, {
			send: (seat, message) => this.trySend(seat, JSON.stringify(message)),
			close: (seat, code) => {
				for (const ws of this.ctx.getWebSockets(seat)) ws.close(code);
			},
		});
		// Waking up after hibernation: the sockets are still there, the memory isn't.
		void ctx.blockConcurrencyWhile(async () => {
			const open = new Set(ctx.getWebSockets().map(seatOf));
			for (const [key, s] of await ctx.storage.list<Seat>({ prefix: 's:' })) {
				this.written.set(key, '');
				if (open.has(s.seat)) seats.set(s.seat, s);
			}
			for (const [key, d] of await ctx.storage.list<DocState>({ prefix: 'd:' })) {
				this.written.set(key, '');
				docs.set(key.slice(2), d);
			}
		});
	}

	/** Called by the kitcms Worker after it checked the session and access. Returns a single-use ticket. */
	async admit(grant: Grant): Promise<string> {
		const ticket = crypto.randomUUID();
		await this.ctx.storage.put<Ticket>(`t:${ticket}`, { grant, expires: Date.now() + TICKET_MS });
		await this.wakeBy(Date.now() + TICKET_MS * 2);
		return ticket;
	}

	/** They went to another page. False: that seat is gone (or isn't theirs), join again. */
	async place(seat: string, userId: string, grant: Grant): Promise<boolean> {
		const ok = this.state.place(seat, userId, grant, Date.now());
		if (ok) await this.persist();
		return ok;
	}

	async kick(userId: string): Promise<void> {
		this.state.kick(userId);
		// Tickets not used yet were given out before the change.
		for (const [key, t] of await this.ctx.storage.list<Ticket>({ prefix: 't:' })) {
			if (t.grant.person.id === userId) await this.ctx.storage.delete(key);
		}
		await this.persist();
	}

	async recolor(userId: string, color: string): Promise<void> {
		this.state.recolor(userId, color);
		await this.persist();
	}

	override async fetch(request: Request): Promise<Response> {
		const key = `t:${new URL(request.url).searchParams.get('ticket') ?? ''}`;
		const ticket = await this.ctx.storage.get<Ticket>(key);
		// `delete` tells whether the row was there: two sockets can't use one ticket.
		if (!ticket || !(await this.ctx.storage.delete(key)) || ticket.expires <= Date.now()) {
			return new Response('This ticket expired.', { status: 403 });
		}
		const { 0: client, 1: server } = new WebSocketPair();
		const seat = crypto.randomUUID();
		this.ctx.acceptWebSocket(server, [seat]);
		server.serializeAttachment(seat);
		this.state.join({ ...ticket.grant, seat, until: Date.now() + SEAT_MS });
		await this.persist();
		return new Response(null, { status: 101, webSocket: client });
	}

	override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		if (typeof message !== 'string' || message.length > MAX_MESSAGE) return ws.close(1009);
		let data: unknown;
		try {
			data = JSON.parse(message);
		} catch {
			return ws.close(1007);
		}
		this.state.message(seatOf(ws), data, Date.now());
		this.timer ??= setTimeout(() => void this.persist(), PERSIST_MS);
	}

	override async webSocketClose(ws: WebSocket): Promise<void> {
		this.state.leave(seatOf(ws));
		await this.persist();
	}

	override async webSocketError(ws: WebSocket): Promise<void> {
		await this.webSocketClose(ws);
	}

	override async alarm(): Promise<void> {
		const now = Date.now();
		const tickets = await this.ctx.storage.list<Ticket>({ prefix: 't:' });
		const old = [...tickets].filter(([, t]) => t.expires <= now).map(([key]) => key);
		for (const key of old) await this.ctx.storage.delete(key);
		await this.persist();
		if (old.length < tickets.size) await this.wakeBy(now + TICKET_MS);
	}

	/** Writes what changed, so waking up after hibernation finds it. */
	private async persist(): Promise<void> {
		clearTimeout(this.timer);
		this.timer = undefined;
		const next = this.state.tick(Date.now());
		const now = new Map<string, unknown>();
		for (const [id, s] of this.state.seats) now.set(`s:${id}`, s);
		for (const [id, d] of this.state.docs) now.set(`d:${id}`, d);
		const { storage } = this.ctx;
		for (const key of [...this.written.keys()]) {
			if (now.has(key)) continue;
			this.written.delete(key);
			await storage.delete(key);
		}
		for (const [key, value] of now) {
			const json = JSON.stringify(value);
			if (this.written.get(key) === json) continue;
			this.written.set(key, json);
			// Too big for one row (2 MB): it stays in memory, and everyone's form still has it.
			await storage.put(key, value).catch(() => storage.delete(key));
		}
		if (next !== undefined) await this.wakeBy(next);
	}

	private async wakeBy(time: number): Promise<void> {
		const at = await this.ctx.storage.getAlarm();
		if (at === null || at > time) await this.ctx.storage.setAlarm(Math.max(time, Date.now() + 1_000));
	}

	private trySend(seat: string, message: string): void {
		for (const ws of this.ctx.getWebSockets(seat)) {
			try {
				ws.send(message);
			} catch {
				// Closing: webSocketClose follows.
			}
		}
	}
}

const seatOf = (ws: WebSocket) => ws.deserializeAttachment() as string;

export type LiveNamespace = DurableObjectNamespace<KitcmsLive>;
type LiveEnv = { [LIVE_BINDING]?: LiveNamespace };

/** Passes a browser's WebSocket to the room. Null when the request is something else. */
export function liveFetch(request: Request, env: LiveEnv): Promise<Response> | null {
	const url = new URL(request.url);
	if (!url.pathname.endsWith(LIVE_PATH)) return null;
	const refuse = (status: number) => Promise.resolve(new Response(null, { status }));
	const rooms = env[LIVE_BINDING];
	if (!rooms) return refuse(404);
	if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return refuse(426);
	// Browsers always send `Origin` with a WebSocket, and don't apply CORS to it.
	if (request.headers.get('origin') !== url.origin) return refuse(403);
	return rooms.get(rooms.idFromName(LIVE_ROOM)).fetch(request);
}

/** Wraps SvelteKit's Worker so live sockets go to the room. Used by the generated Worker entry. */
export function withLive<H extends ExportedHandler<never>>(kit: H): H {
	const inner = kit.fetch as unknown as (r: Request, e: unknown, c: ExecutionContext) => Promise<Response>;
	return {
		...kit,
		fetch: (request: Request, env: LiveEnv, ctx: ExecutionContext) => liveFetch(request, env) ?? inner(request, env, ctx),
	} as unknown as H;
}
