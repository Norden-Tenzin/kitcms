// Live editing of one open document: sends what you change, applies what others change, and tracks who is
// in which field. Created by ../views/Edit.svelte. Saving stays with the edit view: this only tells it
// when there is something of yours to save (`dirty`) and what the latest save was (`since`).
import { untrack } from 'svelte';
import { invalidateAll } from '$app/navigation';
import {
	applyChange,
	diffValues,
	HOLD_IDLE_MS,
	isWithin,
	locate,
	type ClientField,
	type LiveChange,
	type LiveEdit,
	type LiveSeat,
	type ServerMessage,
} from '@kitcms/core/client';
import type { Live, LiveDocument } from './live.svelte';

type Data = Record<string, unknown>;
/** Typing is sent at most this often. */
const SEND_MS = 80;
const MAX_RELOADS = 3;

export interface LiveDocOptions {
	live: Live | undefined;
	/** The admin path of this document. */
	path: string;
	fields: readonly ClientField[];
	/** The form state (a `$state` proxy). */
	values: () => Data;
	since: () => string;
	setSince: (updatedAt: string) => void;
	/** Something needs saving (called again for every further change). */
	onDirty: () => void;
	/** Someone else saved. */
	onSaved: (by: string, publish: boolean) => void;
}

export interface LiveNotice {
	name: string;
	label: string;
	/** What was in the field when it was taken over. */
	text: string;
}

const CONTAINERS = new Set(['group', 'array', 'blocks']);
const clone = <T>(v: T): T => structuredClone(v);

/** Kept while the page reloads a document: changes of yours that were not sent yet. */
let carried: { path: string; changes: LiveChange[]; reloads: number } | null = null;

export class LiveDoc implements LiveDocument {
	/** Someone took over the field you were in. */
	notice = $state.raw<LiveNotice | null>(null);
	/** In step with the room. */
	active = $state(false);

	private readonly seats = $derived.by(() => (this.o.live?.seats ?? []).filter((s) => s.hold));
	/** Form path → the person in that field. */
	private readonly holders = $derived.by(() => {
		const out: Record<string, LiveSeat> = {};
		for (const s of this.seats) {
			const at = locate(this.o.fields, this.o.values(), s.hold!.path);
			if (at) out[at.form] = s;
		}
		return out;
	});

	/** You changed something that isn't saved yet. */
	dirty = false;
	/** The last change of anyone this form has. */
	rev = 0;
	private savedRev = 0;
	/** The form as the room knows it. What differs from it is yours and not sent yet. */
	private shadow: Data;
	/** The form at the last look, to notice your next change. */
	private seen: Data;
	/** The form as last loaded or saved. */
	private base: Data;
	/** Sent, not confirmed. `before` restores the field if the room refuses. */
	private pending: Record<string, { change: LiveChange; before: unknown; sent: number }> = {};
	private hold: { path: string; field: string; form: string } | null = null;
	private typedAt = 0;
	private lastTyped: Record<string, number> = {};
	private timer: ReturnType<typeof setTimeout> | undefined;
	/** The seats of the others on this document. */
	private together: string[] = [];
	private serverUpdatedAt = '';
	/** A change of someone else's could not be applied here: this form must not be saved over theirs. */
	private behind = false;
	private reloads = 0;
	private form: HTMLElement | undefined;

	constructor(private readonly o: LiveDocOptions) {
		this.shadow = untrack(() => $state.snapshot(o.values())) as Data;
		this.base = clone(this.shadow);
		this.seen = clone(this.shadow);
	}

	start(form: HTMLElement | undefined): () => void {
		this.form = form;
		if (carried?.path === this.o.path) {
			const { changes, reloads } = carried;
			this.reloads = reloads;
			for (const c of changes) applyChange(this.o.fields, this.o.values(), c);
		}
		carried = null;
		const detach = this.o.live?.attach(this.o.path, this);
		const focusin = (e: FocusEvent) => this.focus(e.target as HTMLElement);
		const focusout = () => setTimeout(() => this.blur());
		form?.addEventListener('focusin', focusin);
		form?.addEventListener('focusout', focusout);
		return () => {
			form?.removeEventListener('focusin', focusin);
			form?.removeEventListener('focusout', focusout);
			this.flush();
			clearTimeout(this.timer);
			if (this.hold) this.o.live?.send({ type: 'release' });
			detach?.();
		};
	}

	// ----- for the edit view --------------------------------------------------------------------------

	/** The form changed. `values`: a plain snapshot. */
	changed(values: Data): void {
		if (diffValues(this.o.fields, this.seen, values).length === 0) return;
		this.seen = values;
		this.dirty = true;
		this.o.onDirty();
		if (this.active) this.timer ??= setTimeout(() => this.flush(), SEND_MS);
	}

	/** Call right before saving; pass the result to `saved`. */
	saving(): { rev: number; base: Data } {
		this.flush();
		this.dirty = false;
		return { rev: this.rev, base: this.snapshot() };
	}
	saved(updatedAt: string | undefined, save: { rev: number; base: Data }, publish: boolean): void {
		this.base = save.base;
		this.savedRev = Math.max(this.savedRev, save.rev);
		if (updatedAt && this.active) this.o.live?.send({ type: 'saved', updatedAt, upto: save.rev, publish });
	}

	/** After a refused save: waits for the save that came first. True: this form has it now, so save again. */
	async caughtUp(sentSince: string): Promise<boolean> {
		for (let i = 0; i < 20 && this.active && !this.behind; i++) {
			if (this.o.since() !== sentSince) return true;
			await new Promise((r) => setTimeout(r, 100));
		}
		return false;
	}

	// ----- for the fields -----------------------------------------------------------------------------

	/** The person in this field. */
	holder(form: string): LiveSeat | undefined {
		return this.holders[form];
	}
	/** The people in fields inside this row. */
	within(form: string): LiveSeat[] {
		return Object.entries(this.holders)
			.filter(([path]) => isWithin(path, form))
			.map(([, seat]) => seat);
	}
	isMe(seat: LiveSeat): boolean {
		return seat.id === this.o.live?.me?.id;
	}
	/** When they last typed, as a time. */
	typed(seat: LiveSeat): number {
		return Math.max(Date.now() - (seat.hold?.idle ?? 0), this.lastTyped[seat.seat] ?? 0);
	}
	take(form: string): void {
		const at = locate(this.o.fields, this.o.values(), form);
		if (!at) return;
		this.flush();
		this.hold = { path: at.path, field: at.field, form };
		this.typedAt = Date.now();
		this.o.live?.send({ type: 'take', path: at.path, field: at.field });
	}

	// ----- from the connection ------------------------------------------------------------------------

	ready(updatedAt?: string): void {
		this.serverUpdatedAt = updatedAt ?? '';
		this.o.live?.send({ type: 'sync' });
	}

	disconnected(): void {
		this.active = false;
		this.hold = null;
		clearTimeout(this.timer);
		this.timer = undefined;
	}

	people(people: LiveSeat[]): void {
		const path = this.o.path.split('/');
		const id = path[0] === 'globals' ? path[1] : path[2];
		const now = people.filter((p) => p.at?.id === id).map((p) => p.seat);
		// Someone left before saving what they typed: this form has it, so it saves it.
		const left = this.together.some((s) => !now.includes(s));
		this.together = now;
		if (left && this.active && this.rev > this.savedRev) {
			this.dirty = true;
			this.o.onDirty();
		}
	}

	receive(m: ServerMessage): void {
		switch (m.type) {
			case 'doc':
				return this.sync(m.edits, m.rev, m.updatedAt);
			case 'set':
				return this.remote(m.seat, m.edit);
			case 'saved':
				if (m.seat === this.o.live?.seat || this.behind || !this.active) return;
				if (m.updatedAt > this.o.since()) this.o.setSince(m.updatedAt);
				this.savedRev = Math.max(this.savedRev, m.upto);
				this.base = clone(this.shadow);
				return this.o.onSaved(m.name, m.publish);
			case 'lost': {
				const at = locate(this.o.fields, this.o.values(), m.path);
				const value: unknown = at?.parent[at.def.name];
				this.notice = {
					name: m.name,
					label: at?.def.label ?? 'this field',
					text: typeof value === 'string' || typeof value === 'number' ? String(value) : '',
				};
				return this.letGo(m.path);
			}
			case 'refused': {
				const p = this.pending[m.path];
				delete this.pending[m.path];
				if (p) this.put({ ...p.change, value: p.before });
				return this.letGo(m.path);
			}
		}
	}

	private sync(edits: LiveEdit[], rev: number, updatedAt = ''): void {
		const newest = updatedAt > this.serverUpdatedAt ? updatedAt : this.serverUpdatedAt;
		// The room started over (everyone was gone): it needs everything here that isn't saved.
		const from = rev < this.rev ? this.base : this.shadow;
		const mine = [...Object.values(this.pending).map((p) => p.change), ...diffValues(this.o.fields, from, this.snapshot())];
		this.pending = {};
		if (newest > this.o.since()) return void this.reload(mine);
		// What the room has; `flush` then sends the rest.
		if (from === this.base) this.shadow = clone(this.base);
		const keep = mine.map((c) => c.path);
		for (const e of edits) this.put(e, keep);
		this.rev = rev;
		this.behind = false;
		this.active = true;
		this.reloads = 0;
		this.flush();
		const focused = document.activeElement;
		if (focused instanceof HTMLElement && this.form?.contains(focused)) this.focus(focused);
	}

	/** Someone saved while this form wasn't connected: gets their version, then puts unsent changes on top. */
	private async reload(mine: LiveChange[]): Promise<void> {
		if (this.reloads >= MAX_RELOADS) return; // the save check still protects everyone's work
		carried = { path: this.o.path, changes: mine, reloads: this.reloads + 1 };
		await invalidateAll(); // a newer `updatedAt` re-creates the edit view
		if (carried?.path !== this.o.path) return;
		// Still the old version (the page read a copy that was behind).
		carried = null;
		this.reloads++;
		setTimeout(() => this.ready(), 1_000);
	}

	private remote(seat: string, edit: LiveEdit): void {
		if (!this.active) return;
		this.rev = Math.max(this.rev, edit.rev);
		if (seat === this.o.live?.seat) {
			const p = this.pending[edit.path];
			if (p && --p.sent === 0) delete this.pending[edit.path];
			return;
		}
		this.lastTyped[seat] = Date.now();
		this.flush();
		// Changes of ours the room hasn't seen yet come after this one, so they win.
		if (!this.put(edit, Object.keys(this.pending))) {
			this.behind = true;
			this.active = false;
			void this.reload([]);
		}
	}

	/** Applies a change to the form and to `shadow`, so it isn't sent back. */
	private put(change: LiveChange, keep: string[] = []): boolean {
		const held = this.hold ? [...keep, this.hold.path] : keep;
		applyChange(this.o.fields, this.shadow, clone(change), held);
		applyChange(this.o.fields, this.seen, clone(change), held);
		return untrack(() => applyChange(this.o.fields, this.o.values(), clone(change), held));
	}

	private snapshot(): Data {
		return untrack(() => $state.snapshot(this.o.values())) as Data;
	}

	/** Sends what changed here since the last time. */
	private flush(): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		if (!this.active) return;
		const values = this.snapshot();
		const changes = diffValues(this.o.fields, this.shadow, values);
		if (changes.length === 0) return;
		const now = Date.now();
		// The room freed the field while we sat in it: take it again, before someone else does.
		if (this.hold && now - this.typedAt > HOLD_IDLE_MS - 5_000) {
			this.o.live?.send({ type: 'hold', path: this.hold.path, field: this.hold.field });
		}
		this.typedAt = now;
		for (const change of changes) {
			if (!this.o.live?.send({ type: 'set', ...change })) return; // sent after reconnecting
			const at = locate(this.o.fields, this.shadow, change.path);
			const waiting = this.pending[change.path];
			this.pending[change.path] = {
				change,
				before: waiting ? waiting.before : clone(at?.parent[at.def.name]),
				sent: (waiting?.sent ?? 0) + 1,
			};
			if (at) at.parent[at.def.name] = clone(change.value);
		}
	}

	// ----- the field you are in -----------------------------------------------------------------------

	private focus(el: HTMLElement): void {
		if (!this.active) return;
		const shell = el.closest<HTMLElement>('[data-path]');
		const at = shell && locate(this.o.fields, this.o.values(), shell.dataset.path!);
		if (!at || CONTAINERS.has(at.def.type)) return;
		if (this.hold?.path === at.path) return;
		this.flush();
		this.hold = { path: at.path, field: at.field, form: at.form };
		this.typedAt = Date.now();
		this.o.live?.send({ type: 'hold', path: at.path, field: at.field });
	}

	private blur(): void {
		// Switching to another window leaves the focus where it is, and the field with it.
		const shell = document.activeElement?.closest<HTMLElement>('[data-path]');
		const at = shell && locate(this.o.fields, this.o.values(), shell.dataset.path!);
		if (!this.hold || (at && at.path === this.hold.path)) return;
		this.flush();
		this.hold = null;
		this.o.live?.send({ type: 'release' });
	}

	private letGo(path: string): void {
		if (this.hold?.path !== path) return;
		this.hold = null;
		if (document.activeElement instanceof HTMLElement && this.form?.contains(document.activeElement)) document.activeElement.blur();
	}
}
