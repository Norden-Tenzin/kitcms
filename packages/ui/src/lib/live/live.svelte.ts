// The browser's connection to the live room: who is online and where. One per admin tab, kept across
// pages (created by ../Admin.svelte). What happens inside an open document is in ./doc.svelte.ts.
import { getContext, setContext } from 'svelte';
import { resolve } from '$app/paths';
import {
	LIVE_PATH,
	LIVE_RENEW,
	type AdminRoute,
	type ClientMessage,
	type LivePerson,
	type LiveSeat,
	type ServerMessage,
} from '@kitcms/core/client';

const PING_MS = 25_000;
const PONG_MS = 10_000;
/** A seat lasts an hour; asking again also re-checks access. */
const RENEW_MS = 30 * 60_000;
/** Shorter breaks are not worth a message. */
const GRACE_MS = 2_500;

/** An open edit form. */
export interface LiveDocument {
	/** The room knows we are on this page. `updatedAt`: the document's, checked just now. */
	ready(updatedAt?: string): void;
	receive(message: ServerMessage): void;
	disconnected(): void;
	people(people: LiveSeat[]): void;
}

interface Answer {
	me: LivePerson;
	updatedAt?: string;
	ticket?: string;
	moved?: boolean;
}

/** The admin path of a page, as `matchAdminRoute` in @kitcms/core reads it. */
export function livePath(route: AdminRoute): string {
	if (route.view === 'global') return `globals/${route.global}`;
	if (route.view === 'versions' && route.global !== undefined) return `globals/${route.global}/versions`;
	if (route.view === 'versions') return `collections/${route.collection}/${route.id}/versions`;
	if (route.view === 'edit') return `collections/${route.collection}/${route.id}`;
	if (route.view === 'create') return `collections/${route.collection}/create`;
	if (route.view === 'list') return `collections/${route.collection}`;
	return '';
}

const api = (path = '') => resolve('/(kitcms)/api/[...path]', { path: `admin/live${path}` });

export class Live {
	/** Everyone else's open tabs, also your own other ones. */
	seats = $state.raw<LiveSeat[]>([]);
	me = $state.raw<LivePerson | null>(null);
	/** `off`: not connected yet, or not set up: editing works as usual. `lost`: the connection broke. `out`: signed out. */
	status = $state<'off' | 'on' | 'lost' | 'out'>('off');

	/** The other people, once each, with every page they are on. */
	readonly others = $derived.by(() => {
		const byId: Record<string, { person: LivePerson; seats: LiveSeat[] }> = {};
		for (const s of this.seats) if (s.id !== this.me?.id) (byId[s.id] ??= { person: s, seats: [] }).seats.push(s);
		return Object.values(byId);
	});

	seat = '';
	private socket: WebSocket | undefined;
	private wanted = '';
	/** The page the room has us on. */
	private placed: string | undefined;
	private document: LiveDocument | undefined;
	private documentPath = '';
	private moving = false;
	private stopped = true;
	private tries = 0;
	private retry: ReturnType<typeof setTimeout> | undefined;
	private grace: ReturnType<typeof setTimeout> | undefined;
	private pong: ReturnType<typeof setTimeout> | undefined;

	start(): () => void {
		this.stopped = false;
		const ping = setInterval(() => this.ping(), PING_MS);
		const renew = setInterval(() => {
			this.placed = undefined;
			void this.move();
		}, RENEW_MS);
		const offline = () => this.drop();
		const online = () => {
			if (!this.socket) this.reconnect(0);
			else this.ping();
		};
		window.addEventListener('offline', offline);
		window.addEventListener('online', online);
		document.addEventListener('visibilitychange', online);
		void this.connect();
		return () => {
			this.stopped = true;
			clearInterval(ping);
			clearInterval(renew);
			clearTimeout(this.retry);
			clearTimeout(this.grace);
			window.removeEventListener('offline', offline);
			window.removeEventListener('online', online);
			document.removeEventListener('visibilitychange', online);
			this.socket?.close();
		};
	}

	go(path: string): void {
		this.wanted = path;
		if (this.seat) void this.move();
	}

	/** Connects an open edit form at admin path `path`. */
	attach(path: string, document: LiveDocument): () => void {
		this.document = document;
		this.documentPath = path;
		if (this.status === 'on' && this.placed === path) document.ready();
		return () => {
			if (this.document === document) this.document = undefined;
		};
	}

	send(message: ClientMessage): boolean {
		if (this.socket?.readyState !== WebSocket.OPEN) return false;
		this.socket.send(JSON.stringify(message));
		return true;
	}

	async setColor(color: string): Promise<boolean> {
		const before = this.me;
		if (before) this.me = { ...before, color };
		const res = await this.post('/color', { color }).catch(() => null);
		if (!res?.ok) this.me = before;
		return res?.ok === true;
	}

	private post(path: string, body: object): Promise<Response> {
		return fetch(api(path), { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
	}

	private async connect(): Promise<void> {
		if (this.stopped || this.socket) return;
		const path = this.wanted;
		let answer: Answer;
		try {
			const res = await this.post('', { path });
			// Live editing is off, or they were signed out: not something to keep trying.
			if (res.status === 404) return void (this.status = 'off');
			if (res.status === 401 || res.status === 403) {
				clearTimeout(this.grace);
				this.seats = [];
				if (this.status !== 'off') this.status = 'out';
				return;
			}
			if (!res.ok) throw new Error(String(res.status));
			answer = (await res.json()) as Answer;
		} catch {
			return this.reconnect();
		}
		if (this.stopped) return;
		this.me = answer.me;
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- not state
		const url = new URL(resolve('/(kitcms)/admin/[...path]', { path: '' }), location.href);
		url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
		url.pathname = url.pathname.replace(/\/admin\/?$/, LIVE_PATH);
		url.search = `?ticket=${encodeURIComponent(answer.ticket ?? '')}`;
		const socket = new WebSocket(url);
		this.socket = socket;
		socket.onmessage = (e) => {
			clearTimeout(this.pong);
			if (e.data === 'pong') return;
			const message = JSON.parse(String(e.data)) as ServerMessage;
			if (message.type === 'hello') {
				this.seat = message.seat;
				this.status = 'on';
				this.tries = 0;
				clearTimeout(this.grace);
				this.grace = undefined;
				this.arrived(path, answer.updatedAt);
				void this.move();
			} else if (message.type === 'people') {
				this.seats = message.people;
				this.document?.people(message.people);
			} else this.document?.receive(message);
		};
		socket.onclose = (e) => {
			if (this.socket !== socket) return;
			clearTimeout(this.pong);
			this.socket = undefined;
			this.seat = '';
			this.placed = undefined;
			this.document?.disconnected();
			this.lost();
			this.reconnect(e.code === LIVE_RENEW ? 0 : undefined);
		};
	}

	/** Says the connection broke, unless it is back in a moment, or never worked in the first place. */
	private lost(): void {
		if (this.status !== 'on' || this.stopped) return;
		this.grace ??= setTimeout(() => {
			this.grace = undefined;
			this.status = 'lost';
			this.seats = [];
		}, GRACE_MS);
	}

	private reconnect(after = Math.min(500 * 2 ** this.tries++, 10_000) * (0.75 + Math.random() / 2)): void {
		clearTimeout(this.retry);
		if (!this.stopped) this.retry = setTimeout(() => void this.connect(), after);
	}

	private ping(): void {
		if (this.socket?.readyState !== WebSocket.OPEN) return;
		const socket = this.socket;
		socket.send('ping');
		clearTimeout(this.pong);
		this.pong = setTimeout(() => {
			if (this.socket === socket) this.drop();
		}, PONG_MS);
	}

	/** Closes the connection without waiting for the other side, which a broken network never answers. */
	private drop(): void {
		const socket = this.socket;
		socket?.close();
		socket?.onclose?.(new CloseEvent('close'));
	}

	/** Tells the room about the page we are on, one request at a time. */
	private async move(): Promise<void> {
		if (this.moving) return;
		this.moving = true;
		try {
			while (this.seat && this.placed !== this.wanted) {
				const path = this.wanted;
				const seat = this.seat;
				const res = await this.post('', { path, seat });
				if (seat !== this.seat) continue; // reconnected meanwhile
				const answer = res.ok ? ((await res.json()) as Answer) : null;
				if (!answer?.moved) {
					this.drop();
					break;
				}
				this.me = answer.me;
				this.arrived(path, answer.updatedAt);
			}
		} catch {
			this.drop();
		} finally {
			this.moving = false;
		}
	}

	private arrived(path: string, updatedAt: string | undefined): void {
		this.placed = path;
		if (this.document && this.documentPath === path) this.document.ready(updatedAt);
	}
}

const KEY = Symbol('kitcms-live');
export const setLive = (live: Live): Live => setContext(KEY, live);
export const getLive = (): Live | undefined => getContext<Live | undefined>(KEY);

/** People with an open tab that `match`es, once each. */
export function peopleAt(live: Live | undefined, match: (at: NonNullable<LiveSeat['at']>) => boolean): LivePerson[] {
	return (live?.others ?? []).filter((o) => o.seats.some((s) => s.at && match(s.at))).map((o) => o.person);
}
