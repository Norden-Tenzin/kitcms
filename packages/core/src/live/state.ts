// The room's rules, without any Cloudflare API: who is here, who has which field, and which changes go to
// whom. ./room.ts connects it to WebSockets and storage. SECURITY-CRITICAL: everything a browser sends is
// untrusted; what a person may see and change (`Grant`) comes from the Worker only.

import { HOLD_IDLE_MS, isWithin, keepsPlace, withoutFields, LIVE_RENEW, type ClientMessage, type LiveEdit, type LivePerson, type LiveSeat, type ServerMessage } from './protocol';

/** A seat must come back for a new ticket after this, so access is checked again. */
export const SEAT_MS = 60 * 60_000;
const MAX_PATH = 2_000;

/** Where someone is and what they may do there, decided by the Worker (./server.ts). */
export interface Place {
	section: string;
	id?: string;
	title?: string;
	/** Their edit form is open and they may save it. */
	edit: boolean;
	/** Config paths they may not read: never sent to them. */
	hidden: string[];
	/** Config paths whose read rule depends on the content: not sent live, they see it after a reload. */
	unsure: string[];
	/** Config paths they may not (or may only sometimes) change: their changes there aren't passed on. */
	locked: string[];
}

export interface Grant {
	person: LivePerson;
	/** Per section: 1 = they may know someone is in it, 2 = also which document. */
	sees: Record<string, 1 | 2>;
	at?: Place;
}

export interface Seat extends Grant {
	seat: string;
	until: number;
	hold?: { path: string; field: string; typed: number };
	/** Something changed that they were not sent: their next save must be refused as out of date. */
	stale?: boolean;
}

/** Changes nobody saved yet, for one open document. Forgotten when the last person leaves it. */
export interface DocState {
	rev: number;
	edits: LiveEdit[];
	updatedAt?: string;
}

export interface RoomOutput {
	send(seat: string, message: ServerMessage): void;
	close(seat: string, code: number): void;
}

const docKey = (at: Place | undefined) => (at?.id !== undefined ? `${at.section}/${at.id}` : undefined);

export class RoomState {
	constructor(
		readonly seats: Map<string, Seat>,
		readonly docs: Map<string, DocState>,
		private readonly out: RoomOutput,
	) {}

	join(seat: Seat): void {
		this.seats.set(seat.seat, seat);
		this.out.send(seat.seat, { type: 'hello', seat: seat.seat });
		this.sendPeople();
	}

	leave(id: string): void {
		const seat = this.seats.get(id);
		if (!seat) return;
		this.seats.delete(id);
		this.forgetEmptyDoc(docKey(seat.at));
		this.sendPeople();
	}

	/** They opened another page. `userId` is the signed-in user asking: a seat only moves for its owner. */
	place(id: string, userId: string, grant: Grant, now: number): boolean {
		const seat = this.seats.get(id);
		if (!seat || seat.person.id !== userId) return false;
		const from = docKey(seat.at);
		Object.assign(seat, { sees: grant.sees, at: grant.at, until: now + SEAT_MS });
		if (from !== docKey(grant.at)) {
			seat.hold = undefined;
			seat.stale = false;
			this.forgetEmptyDoc(from);
		}
		this.sendPeople();
		return true;
	}

	/** Signed out, deleted, or their role changed: every tab must ask again. */
	kick(userId: string): void {
		for (const s of [...this.seats.values()]) if (s.person.id === userId) this.drop(s);
	}

	recolor(userId: string, color: string): void {
		for (const s of this.seats.values()) if (s.person.id === userId) s.person = { ...s.person, color };
		this.sendPeople();
	}

	/** Frees idle fields and expired seats. Returns when it has to run again, if at all. */
	tick(now: number): number | undefined {
		let changed = false;
		for (const s of [...this.seats.values()]) {
			if (s.until <= now) this.drop(s);
			else if (s.hold && s.hold.typed + HOLD_IDLE_MS <= now) {
				s.hold = undefined;
				changed = true;
			}
		}
		if (changed) this.sendPeople();
		const times = [...this.seats.values()].flatMap((s) => [s.until, ...(s.hold ? [s.hold.typed + HOLD_IDLE_MS] : [])]);
		return times.length > 0 ? Math.min(...times) : undefined;
	}

	message(id: string, raw: unknown, now: number): void {
		const seat = this.seats.get(id);
		const m = parse(raw);
		if (!seat || !m) return;
		if (seat.until <= now) return this.drop(seat);
		const key = docKey(seat.at);
		if (key === undefined || !seat.at!.edit) return;
		let doc = this.docs.get(key);
		if (!doc) this.docs.set(key, (doc = { rev: 0, edits: [] }));

		switch (m.type) {
			case 'sync': {
				seat.stale = false;
				const edits = doc.edits.flatMap((e) => this.forViewer(seat, e) ?? []);
				return this.out.send(id, { type: 'doc', edits, rev: doc.rev, ...(doc.updatedAt ? { updatedAt: doc.updatedAt } : {}) });
			}
			case 'release':
				if (!seat.hold) return;
				seat.hold = undefined;
				return this.sendPeople();
			case 'hold':
			case 'take': {
				const holder = this.holder(key, m.path, id);
				if (holder && m.type === 'hold') return this.out.send(id, { type: 'refused', path: m.path });
				if (holder) {
					holder.hold = undefined;
					this.out.send(holder.seat, { type: 'lost', path: m.path, name: seat.person.name });
				}
				seat.hold = { path: m.path, field: m.field, typed: now };
				return this.sendPeople();
			}
			case 'set': {
				if (this.holder(key, m.path, id)) return this.out.send(id, { type: 'refused', path: m.path });
				if (seat.hold && isWithin(m.path, seat.hold.path)) seat.hold.typed = now;
				// What they may not change is not passed on: someone who may would save it for them.
				const allowed = withoutFields(m.value, m.field, seat.at!.locked);
				if (allowed.touched.length > 0) for (const s of this.inDoc(key)) if (s !== seat) s.stale = true;
				if (allowed.value === undefined) return;
				// Nobody can remove the row someone else is typing in.
				const inUse = this.inDoc(key).some(
					(s) => s !== seat && s.hold && isWithin(s.hold.path, m.path) && !keepsPlace(m.path, m.value, s.hold.path),
				);
				if (inUse) return this.out.send(id, { type: 'refused', path: m.path });
				this.record(key, doc, { path: m.path, field: m.field, value: allowed.value }, seat);
				return;
			}
			case 'saved': {
				doc.updatedAt = m.updatedAt;
				// What they can't write (or never saw) was not in their save.
				const { hidden, unsure, locked } = seat.at!;
				const not = [...hidden, ...unsure, ...locked];
				doc.edits = doc.edits.filter((e) => e.rev > m.upto || withoutFields(e.value, e.field, not).touched.length > 0);
				for (const s of this.inDoc(key)) {
					// Someone who missed a change keeps their old `updatedAt`, so their save is refused.
					if (s.stale) continue;
					this.out.send(s.seat, { type: 'saved', seat: id, name: seat.person.name, updatedAt: m.updatedAt, upto: m.upto, publish: m.publish });
				}
			}
		}
	}

	private record(key: string, doc: DocState, change: Omit<LiveEdit, 'rev'>, from: Seat): void {
		// A whole list replaces the changes inside it, except in fields someone else is typing in right now.
		const busy = this.inDoc(key).flatMap((s) => (s !== from && s.hold && isWithin(s.hold.path, change.path) ? [s.hold.path] : []));
		const inside = doc.edits.filter((e) => isWithin(e.path, change.path));
		const kept = inside.filter((e) => busy.some((b) => isWithin(e.path, b)));
		doc.edits = doc.edits.filter((e) => !inside.includes(e));
		for (const e of [change, ...kept]) {
			const edit: LiveEdit = { rev: ++doc.rev, path: e.path, field: e.field, value: e.value };
			doc.edits.push(edit);
			for (const s of this.inDoc(key)) {
				const visible = this.forViewer(s, edit);
				if (visible) this.out.send(s.seat, { type: 'set', seat: e === change ? from.seat : '', edit: visible });
			}
		}
	}

	private forViewer(seat: Seat, edit: LiveEdit): LiveEdit | null {
		const { hidden, unsure } = seat.at!;
		const shown = withoutFields(edit.value, edit.field, [...hidden, ...unsure]);
		if (shown.touched.some((t) => unsure.includes(t))) seat.stale = true;
		return shown.value === undefined ? null : { ...edit, value: shown.value };
	}

	private inDoc(key: string): Seat[] {
		return [...this.seats.values()].filter((s) => docKey(s.at) === key && s.at!.edit);
	}

	private holder(key: string, path: string, except: string): Seat | undefined {
		return this.inDoc(key).find((s) => s.seat !== except && s.hold && isWithin(path, s.hold.path));
	}

	private drop(seat: Seat): void {
		this.leave(seat.seat);
		this.out.close(seat.seat, LIVE_RENEW);
	}

	private forgetEmptyDoc(key: string | undefined): void {
		if (key !== undefined && ![...this.seats.values()].some((s) => docKey(s.at) === key)) this.docs.delete(key);
	}

	private sendPeople(now = Date.now()): void {
		const all = [...this.seats.values()];
		for (const viewer of all) {
			const people = all.filter((s) => s !== viewer).map((s) => this.describe(s, viewer, now));
			this.out.send(viewer.seat, { type: 'people', people });
		}
	}

	private describe(s: Seat, viewer: Seat, now: number): LiveSeat {
		const out: LiveSeat = { seat: s.seat, ...s.person };
		if (!s.at) return out;
		const together = docKey(s.at) !== undefined && docKey(s.at) === docKey(viewer.at);
		const sees = together ? 2 : Object.hasOwn(viewer.sees, s.at.section) ? viewer.sees[s.at.section] : 0;
		if (!sees) return out;
		out.at = { section: s.at.section, ...(sees === 2 && s.at.id !== undefined ? { id: s.at.id, title: s.at.title } : {}) };
		if (together && s.hold) {
			const { hidden, unsure } = viewer.at!;
			const secret = [...hidden, ...unsure].some((h) => isWithin(s.hold!.field, h));
			if (!secret) out.hold = { path: s.hold.path, idle: Math.max(0, now - s.hold.typed) };
		}
		return out;
	}
}

/** Checks a browser's message. Null: not one we know. */
function parse(raw: unknown): ClientMessage | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const m = raw as Record<string, unknown>;
	const str = (v: unknown, max: number): v is string => typeof v === 'string' && v !== '' && v.length <= max;
	const place = str(m.path, MAX_PATH) && str(m.field, MAX_PATH) ? { path: m.path, field: m.field } : null;
	switch (m.type) {
		case 'sync':
		case 'release':
			return { type: m.type };
		case 'hold':
		case 'take':
			return place && { type: m.type, ...place };
		case 'set':
			return place && 'value' in m ? { type: 'set', ...place, value: m.value } : null;
		case 'saved':
			return str(m.updatedAt, 40) && Number.isSafeInteger(m.upto)
				? { type: 'saved', updatedAt: m.updatedAt, upto: m.upto as number, publish: m.publish === true }
				: null;
		default:
			return null;
	}
}
