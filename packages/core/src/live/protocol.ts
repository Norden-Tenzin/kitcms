// What the admin and the live room say to each other, and how a change is described. Browser-safe, no
// imports with side effects: used by the admin UI, the Worker and the room (./room.ts).
//
// A change names its field by a STABLE path: like a form path, but rows by id instead of index
// (`sections.01J….heading`), so it still points at the right row after someone reorders the list. Its
// `field` is the path in the config (`sections.hero.heading`), which access rules are checked against.

import type { AnyField, Mode } from '../config/sanitized';

type Field = AnyField<Mode>;
type Data = Record<string, unknown>;

/** Where browsers open the WebSocket (after the base path). Handled before SvelteKit, see `withLive` in ./room. */
export const LIVE_PATH = '/__kitcms/live';

/** What others see about someone. */
export interface LivePerson {
	id: string;
	name: string;
	color: string;
}

/** Someone else who has the admin open. One entry per open tab. */
export interface LiveSeat extends LivePerson {
	seat: string;
	/** Absent when they are somewhere you may not see. */
	at?: {
		/** Collection slug, or `_global_<slug>`. */
		section: string;
		/** Absent when you may see the section but perhaps not this document. */
		id?: string;
		title?: string;
	};
	/** The field they are in, only for people on the same document. `idle`: ms since they last typed. */
	hold?: { path: string; idle: number };
}

export interface LiveChange {
	path: string;
	field: string;
	value: unknown;
}
export interface LiveEdit extends LiveChange {
	rev: number;
}

export type ClientMessage =
	/** The edit form (re)loaded its values from the server. */
	| { type: 'sync' }
	| { type: 'hold'; path: string; field: string }
	| { type: 'release' }
	| { type: 'take'; path: string; field: string }
	| { type: 'set'; path: string; field: string; value: unknown }
	/** A save went through. It contained every change up to `upto`. */
	| { type: 'saved'; updatedAt: string; upto: number; publish: boolean };

export type ServerMessage =
	| { type: 'hello'; seat: string }
	/** Everyone else. Always the whole list. */
	| { type: 'people'; people: LiveSeat[] }
	/** The answer to `sync`: changes nobody saved yet, and the last save the room knows of. */
	| { type: 'doc'; edits: LiveEdit[]; rev: number; updatedAt?: string }
	| { type: 'set'; seat: string; edit: LiveEdit }
	| { type: 'saved'; seat: string; name: string; updatedAt: string; upto: number; publish: boolean }
	/** Someone took over the field you were in. */
	| { type: 'lost'; path: string; name: string }
	/** Someone else has this field, so your `hold` or `set` did nothing. */
	| { type: 'refused'; path: string };

/** A field frees up this long after the last keystroke. */
export const HOLD_IDLE_MS = 3 * 60_000;
/** Close code: sign-in or access changed. Ask for a new ticket. */
export const LIVE_RENEW = 4001;

// ---------------------------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------------------------

const HEX = /^#[0-9a-f]{6}$/i;
export const isLiveColor = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

function hue(hex: string): number | null {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
	const max = Math.max(r, g, b);
	const d = max - Math.min(r, g, b);
	if (d < 0.08) return null; // a grey
	const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
	return (h * 60 + 360) % 360;
}

function fromHue(h: number): string {
	const [s, l] = [0.65, 0.38];
	const part = (n: number) => {
		const k = (n + h / 30) % 12;
		const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(v * 255).toString(16).padStart(2, '0');
	};
	return `#${part(0)}${part(8)}${part(4)}`;
}

/** A colour for someone new: the middle of the widest gap between the colours in use. */
export function pickLiveColor(used: readonly unknown[]): string {
	const hues = used.filter(isLiveColor).map(hue).filter((h) => h !== null).sort((a, b) => a - b);
	if (hues.length === 0) return fromHue(190);
	let best = { at: 0, gap: -1 };
	hues.forEach((h, i) => {
		const next = i + 1 < hues.length ? hues[i + 1]! : hues[0]! + 360;
		if (next - h > best.gap) best = { at: h + (next - h) / 2, gap: next - h };
	});
	return fromHue(best.at % 360);
}

/** Black or white, whichever is easier to read on `color`. */
export function textOn(color: string): '#000000' | '#ffffff' {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const v = parseInt(color.slice(i, i + 2), 16) / 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return 1.05 / (light + 0.05) >= (light + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

// ---------------------------------------------------------------------------------------------
// Paths and changes
// ---------------------------------------------------------------------------------------------

function isObject(v: unknown): v is Data {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}
const rowId = (row: unknown): string | undefined =>
	isObject(row) && typeof row.id === 'string' && row.id !== '' ? row.id : undefined;
/** Ids are ULIDs or UUIDs, but imported content can have anything: a dot would split the path. */
const enc = (id: string) => encodeURIComponent(id).replaceAll('.', '%2E');

/** The fields of one row, and the path segment its block type adds. */
function rowShape(field: Field, row: unknown): { fields: readonly Field[]; via: string } | null {
	if (field.type === 'array') return { fields: field.fields as readonly Field[], via: '' };
	if (field.type !== 'blocks' || !isObject(row)) return null;
	const block = field.blocks.find((b) => b.slug === row.blockType);
	return block ? { fields: block.fields as readonly Field[], via: `.${block.slug}` } : null;
}

/** True when `path` is `parent` or inside it. */
export const isWithin = (path: string, parent: string) => path === parent || path.startsWith(`${parent}.`);

export interface Located {
	/** The form path (rows by index). */
	form: string;
	/** Stable path (rows by id). */
	path: string;
	/** Path in the config. */
	field: string;
	def: Field;
	parent: Data;
}

/** Finds a field by form path or stable path. Null when it isn't there (a row someone removed). */
export function locate(fields: readonly Field[], values: Data, path: string): Located | null {
	const parts = path.split('.');
	let at: { fields: readonly Field[]; parent: Data; form: string; path: string; field: string } = {
		fields, parent: values, form: '', path: '', field: '',
	};
	const join = (a: string, b: string) => (a ? `${a}.${b}` : b);
	for (let i = 0; i < parts.length; i++) {
		const name = parts[i]!;
		const def = at.fields.find((f) => f.name === name);
		if (!def) return null;
		const here = { form: join(at.form, name), path: join(at.path, name), field: join(at.field, name) };
		if (i === parts.length - 1) return { ...here, def, parent: at.parent };
		const value = at.parent[name];
		if (def.type === 'group') {
			if (!isObject(value)) return null;
			at = { ...here, fields: def.fields as readonly Field[], parent: value };
			continue;
		}
		if (!Array.isArray(value)) return null;
		const key = parts[++i]!;
		const byId = value.findIndex((r) => rowId(r) !== undefined && enc(rowId(r)!) === key);
		const index = byId >= 0 ? byId : /^\d{1,6}$/.test(key) ? Number(key) : -1;
		const row: unknown = value[index];
		const id = rowId(row);
		const shape = rowShape(def, row);
		// The row itself (`sections.0`) isn't a field; a row without an id has no stable path.
		if (!shape || id === undefined || i === parts.length - 1) return null;
		at = {
			fields: shape.fields,
			parent: row as Data,
			form: `${here.form}.${index}`,
			path: `${here.path}.${enc(id)}`,
			field: `${here.field}${shape.via}`,
		};
	}
	return null;
}

/** Form fields turn "nothing" into their own empty value when they open: not a change. */
const plain = (v: unknown) => (v === undefined || (Array.isArray(v) && v.length === 0) ? null : v);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(plain(a)) === JSON.stringify(plain(b));

/**
 * What changed between two plain snapshots of a form, as small as possible: one entry per field, also
 * inside groups and rows. A list whose rows were added, removed or moved is one entry with the whole list.
 */
export function diffValues(fields: readonly Field[], before: Data, after: Data, path = '', via = ''): LiveChange[] {
	const out: LiveChange[] = [];
	for (const field of fields) {
		const [a, b] = [before[field.name], after[field.name]];
		if (same(a, b)) continue;
		const here = path ? `${path}.${field.name}` : field.name;
		const schema = via ? `${via}.${field.name}` : field.name;
		if (field.type === 'group' && isObject(a) && isObject(b)) {
			out.push(...diffValues(field.fields as readonly Field[], a, b, here, schema));
			continue;
		}
		if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
			const aligned = b.every((row, i) => {
				const old: unknown = a[i];
				return rowId(row) !== undefined && rowId(row) === rowId(old) && (row as Data).blockType === (old as Data).blockType && rowShape(field, row);
			});
			if (aligned) {
				b.forEach((row, i) => {
					const shape = rowShape(field, row)!;
					out.push(...diffValues(shape.fields, a[i] as Data, row as Data, `${here}.${enc(rowId(row)!)}`, `${schema}${shape.via}`));
				});
				continue;
			}
		}
		out.push({ path: here, field: schema, value: b ?? null });
	}
	return out;
}

/** Puts someone else's value in place of `old`, keeping what they couldn't send (fields hidden from you or them). */
function adopt(field: Field, old: unknown, value: unknown): unknown {
	if (field.type === 'group' && isObject(value) && isObject(old)) return adoptAll(field.fields as readonly Field[], old, value);
	if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
		const rows = new Map((Array.isArray(old) ? old : []).map((r) => [rowId(r), r as Data]));
		return value.map((row) => {
			const shape = rowShape(field, row);
			const prev = rowId(row) !== undefined ? rows.get(rowId(row)) : undefined;
			return shape && prev && prev.blockType === (row as Data).blockType ? adoptAll(shape.fields, prev, row as Data) : row;
		});
	}
	return value;
}
function adoptAll(fields: readonly Field[], old: Data, value: Data): Data {
	const out: Data = { ...old, ...value };
	for (const f of fields) if (Object.hasOwn(value, f.name) && Object.hasOwn(old, f.name)) out[f.name] = adopt(f, old[f.name], value[f.name]);
	return out;
}

/**
 * Applies a change to `values` (mutates it). Fields in `keep` (stable paths: the ones you are in) hold on
 * to their current value, also when a whole list around them is replaced. False when its place is gone.
 */
export function applyChange(fields: readonly Field[], values: Data, change: LiveChange, keep: readonly string[] = []): boolean {
	if (keep.some((k) => isWithin(change.path, k))) return true;
	const at = locate(fields, values, change.path);
	// The room filters by `change.field`, but only the form knows which field a path really is.
	if (!at || at.field !== change.field) return false;
	// The form needs the right shape here, and the value is untrusted.
	const { type } = at.def;
	if (type === 'group' && !isObject(change.value)) return true;
	if ((type === 'array' || type === 'blocks') && !(Array.isArray(change.value) && change.value.every(isObject))) return true;
	const kept = keep
		.filter((k) => isWithin(k, change.path))
		.map((k) => locate(fields, values, k))
		.filter((k) => k !== null)
		.map((k) => ({ path: k.path, value: k.parent[k.def.name] }));
	at.parent[at.def.name] = adopt(at.def, at.parent[at.def.name], change.value);
	for (const k of kept) {
		const now = locate(fields, values, k.path);
		if (now) now.parent[now.def.name] = k.value;
	}
	return true;
}

/**
 * Removes the fields named in `drop` (config paths) from a value at config path `field`. `touched` tells
 * which of them were there. Undefined value: the whole field is one of them.
 */
export function withoutFields(value: unknown, field: string, drop: readonly string[]): { value: unknown; touched: string[] } {
	const outer = drop.find((d) => isWithin(field, d));
	if (outer !== undefined) return { value: undefined, touched: [outer] };
	const inside = drop.filter((d) => isWithin(d, field));
	if (inside.length === 0) return { value, touched: [] };
	const touched = new Set<string>();
	// Both readings of a row, with and without its `blockType`: the value is untrusted, and the room can't
	// tell an array from a list of blocks. At worst this removes too much.
	const walk = (v: unknown, ats: string[]): unknown => {
		if (Array.isArray(v)) {
			return v.map((row) => walk(row, isObject(row) && typeof row.blockType === 'string' ? [...ats, ...ats.map((at) => `${at}.${String(row.blockType)}`)] : ats));
		}
		if (!isObject(v)) return v;
		const out: Data = {};
		for (const [key, child] of Object.entries(v)) {
			if (key === '__proto__') continue;
			const here = ats.map((at) => `${at}.${key}`);
			const hit = inside.find((d) => here.includes(d));
			if (hit !== undefined) touched.add(hit);
			else out[key] = inside.some((d) => here.some((h) => isWithin(d, h))) ? walk(child, here) : child;
		}
		return out;
	};
	return { value: walk(value, [field]), touched: [...touched] };
}

/** Is the place at stable path `path` still inside `value`, the new value of `parent`? False: its row is gone. */
export function keepsPlace(parent: string, value: unknown, path: string): boolean {
	let at: unknown = value;
	for (const part of path.slice(parent.length + 1).split('.').filter(Boolean)) {
		if (Array.isArray(at)) {
			at = at.find((r) => rowId(r) !== undefined && enc(rowId(r)!) === part);
			if (at === undefined) return false;
		} else if (isObject(at)) at = at[part];
		else return true;
	}
	return true;
}
