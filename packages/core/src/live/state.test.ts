// The room's rules (SECURITY-CRITICAL): what each person is sent, and whose changes are passed on.
import { beforeEach, describe, expect, it } from 'vitest';
import { HOLD_IDLE_MS, LIVE_RENEW, type LiveSeat, type ServerMessage } from './protocol';
import { RoomState, SEAT_MS, type Grant, type Place, type Seat } from './state';

let sent: Record<string, ServerMessage[]>;
let closed: [string, number][];
let room: RoomState;

const place = (over: Partial<Place> = {}): Place => ({
	section: 'posts', id: 'd1', title: 'Hello', edit: true, hidden: [], unsure: [], locked: [], ...over,
});
const grant = (id: string, at: Place | null, sees: Grant['sees'] = { posts: 2 }): Grant => ({
	person: { id, name: id.toUpperCase(), color: '#112233' }, sees, ...(at ? { at } : {}),
});
const join = (seat: string, at: Place | null = place(), sees?: Grant['sees']) =>
	room.join({ ...grant(seat, at, sees), seat, until: SEAT_MS } satisfies Seat);
const say = (seat: string, m: unknown, now = 0) => room.message(seat, m, now);
const set = (seat: string, path: string, value: unknown, field = path) => say(seat, { type: 'set', path, field, value });
const last = <T extends ServerMessage['type']>(seat: string, type: T) =>
	sent[seat]?.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type).at(-1);
const seen = (viewer: string, who: string): LiveSeat | undefined => last(viewer, 'people')?.people.find((p) => p.seat === who);
const clear = () => Object.keys(sent).forEach((k) => (sent[k] = []));

beforeEach(() => {
	sent = {};
	closed = [];
	room = new RoomState(new Map(), new Map(), {
		send: (seat, m) => (sent[seat] ??= []).push(structuredClone(m)),
		close: (seat, code) => closed.push([seat, code]),
	});
});

describe('presence', () => {
	it('shows the page only to people who may see it', () => {
		join('a');
		join('b', null, { posts: 2 });
		join('c', null, { posts: 1 });
		join('d', null, {});
		expect(seen('b', 'a')?.at).toEqual({ section: 'posts', id: 'd1', title: 'Hello' });
		expect(seen('c', 'a')?.at).toEqual({ section: 'posts' });
		expect(seen('d', 'a')).toEqual({ seat: 'a', id: 'a', name: 'A', color: '#112233' });
		expect(seen('a', 'a')).toBeUndefined();
		room.leave('a');
		expect(seen('b', 'a')).toBeUndefined();
	});
	it('a seat only moves for its owner', () => {
		join('a');
		expect(room.place('a', 'mallory', grant('mallory', place({ id: 'd2' })), 0)).toBe(false);
		expect(room.place('nope', 'a', grant('a', null), 0)).toBe(false);
		expect(room.place('a', 'a', grant('a', place({ id: 'd2' })), 0)).toBe(true);
	});
	it('closes every tab of a kicked user, and expired seats', () => {
		join('a');
		join('b');
		room.kick('a');
		expect(closed).toEqual([['a', LIVE_RENEW]]);
		expect(seen('b', 'a')).toBeUndefined();
		room.tick(SEAT_MS);
		expect(closed).toHaveLength(2);
		join('c');
		set('a', 'title', 'after the kick');
		expect(last('c', 'set')).toBeUndefined();
	});
});

describe('holds', () => {
	const hold = { type: 'hold', path: 'title', field: 'title' };
	beforeEach(() => {
		join('a');
		join('b');
	});
	it('one person per field; changes by others are refused', () => {
		say('a', hold);
		expect(seen('b', 'a')?.hold?.path).toBe('title');
		say('b', hold);
		expect(last('b', 'refused')).toEqual({ type: 'refused', path: 'title' });
		set('b', 'title', 'mine');
		expect(last('a', 'set')).toBeUndefined();
		say('a', { type: 'release' });
		set('b', 'title', 'mine');
		expect(last('a', 'set')?.edit.value).toBe('mine');
	});
	it('frees after a while without typing, when leaving and when going elsewhere', () => {
		say('a', hold);
		say('a', { type: 'set', path: 'title', field: 'title', value: 'x' }, 1000);
		expect(room.tick(HOLD_IDLE_MS)).toBe(HOLD_IDLE_MS + 1000);
		expect(room.seats.get('a')?.hold).toBeDefined();
		room.tick(HOLD_IDLE_MS + 1000);
		expect(room.seats.get('a')?.hold).toBeUndefined();
		say('a', hold);
		room.place('a', 'a', grant('a', null), 0);
		expect(room.seats.get('a')?.hold).toBeUndefined();
	});
	it('takeover tells the other person', () => {
		say('a', hold);
		say('b', { ...hold, type: 'take' });
		expect(last('a', 'lost')).toEqual({ type: 'lost', path: 'title', name: 'B' });
		set('a', 'title', 'late');
		expect(last('a', 'refused')).toBeDefined();
	});
	it('a list can change around a row in use, but that row can not be removed', () => {
		say('a', { type: 'hold', path: 'rows.r1.label', field: 'rows.label' });
		set('a', 'rows.r1.label', 'typing', 'rows.label');
		set('b', 'rows', [{ id: 'r2', label: 'y' }]);
		expect(last('b', 'refused')).toEqual({ type: 'refused', path: 'rows' });
		set('b', 'rows', [{ id: 'r2', label: 'y' }, { id: 'r1', label: 'old' }]);
		expect(last('a', 'set')?.edit.path).toBe('rows.r1.label'); // sent again, after the list
		join('c');
		say('c', { type: 'sync' });
		expect(last('c', 'doc')?.edits.map((e) => e.path)).toEqual(['rows', 'rows.r1.label']);
	});
	it('read-only viewers and people on other documents change nothing', () => {
		join('c', place({ edit: false }));
		join('d', place({ id: 'd2' }));
		clear();
		for (const s of ['c', 'd']) {
			say(s, hold);
			set(s, 'title', 'x');
			say(s, { type: 'saved', updatedAt: 'x', upto: 9, publish: true });
		}
		expect(sent.a!.filter((m) => m.type !== 'people')).toEqual([]);
	});
	it('ignores junk', () => {
		clear();
		for (const m of [null, 1, 'x', [], {}, { type: 'set', path: 'a' }, { type: 'set', path: {}, field: 'a', value: 1 }, { type: 'hold', path: 'x'.repeat(3000), field: 'x' }]) say('a', m);
		expect(Object.values(sent).flat()).toEqual([]);
	});
});

describe('private fields', () => {
	it('never sends what someone may not read, not even inside a list, on sync or as a hold', () => {
		join('a');
		join('b', place({ hidden: ['secret', 'rows.price'], locked: ['secret', 'rows.price'] }));
		clear();
		say('a', { type: 'hold', path: 'secret', field: 'secret' });
		set('a', 'secret', 'S3CRET');
		set('a', 'rows', [{ id: 'r1', label: 'l', price: 'S3CRET' }]);
		say('b', { type: 'sync' });
		expect(JSON.stringify(sent.b)).not.toContain('S3CRET');
		expect(seen('b', 'a')?.hold).toBeUndefined();
		expect(last('b', 'set')?.edit.value).toEqual([{ id: 'r1', label: 'l' }]);
	});
	it("a change someone may not make isn't passed on to people who could save it", () => {
		join('a', place({ locked: ['price', 'rows.price'] }));
		join('b');
		clear();
		set('a', 'price', 0);
		set('a', 'rows', [{ id: 'r1', price: 0 }]);
		expect(sent.b!.filter((m) => m.type === 'set')).toHaveLength(1);
		expect(last('b', 'set')?.edit.value).toEqual([{ id: 'r1' }]);
	});
	it('when it depends on the content: not sent, and their next save is refused until they reload', () => {
		join('a');
		join('b', place({ unsure: ['notes'] }));
		set('a', 'notes', 'x');
		say('a', { type: 'saved', updatedAt: 'T2', upto: 1, publish: false });
		expect(last('b', 'set')).toBeUndefined();
		expect(last('b', 'saved')).toBeUndefined();
		say('b', { type: 'sync' });
		say('a', { type: 'saved', updatedAt: 'T3', upto: 1, publish: false });
		expect(last('b', 'saved')?.updatedAt).toBe('T3');
	});
});

describe('saves', () => {
	it('forgets what was saved, and keeps what came after or what the saver could not write', () => {
		join('a');
		join('b', place({ locked: ['price'] }));
		set('a', 'title', 1);
		set('a', 'price', 2);
		set('a', 'body', 3);
		say('b', { type: 'saved', updatedAt: 'T2', upto: 2, publish: false });
		expect(last('a', 'saved')).toMatchObject({ seat: 'b', updatedAt: 'T2', upto: 2 });
		join('c');
		say('c', { type: 'sync' });
		expect(last('c', 'doc')).toMatchObject({ updatedAt: 'T2', rev: 3, edits: [{ path: 'price' }, { path: 'body' }] });
	});
	it('forgets the document when the last person leaves it', () => {
		join('a');
		set('a', 'title', 1);
		room.leave('a');
		expect(room.docs.size).toBe(0);
	});
});
