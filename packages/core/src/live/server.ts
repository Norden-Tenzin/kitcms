// The app's side of live editing: finds the room, decides what each person may see and change there, and
// admits them. SECURITY-CRITICAL: the room trusts every `Grant` it gets (./state.ts).
import { collectionAccess, isAdmin, mergeWhere, UPLOAD_FIELDS } from '../access/engine';
import { collectionEntitled } from '../access/entitlements';
import type { Cms } from '../api/types';
import type { KitcmsReq } from '../config/hooks';
import type { SanitizedCollection, SanitizedConfig, SanitizedField } from '../config/sanitized';
import { isKitcmsError } from '../errors';
import type { LiveNamespace } from './room';
import type { Grant, Place } from './state';

/** `vite dev`: set by ../vite/live-dev.ts, because Durable Objects don't work in Node. */
const LIVE_DEV = Symbol.for('kitcms.live.dev');
// Same values as in ./room.ts, which can't be imported here: it needs workerd.
const LIVE_ROOM = 'admin';

/** The room, or undefined when the app has no `KITCMS_LIVE` binding (live editing is then off). */
export function liveRoom(env: Record<string, unknown>) {
	const rooms = ((globalThis as Record<symbol, unknown>)[LIVE_DEV] ?? env.KITCMS_LIVE) as LiveNamespace | undefined;
	return rooms?.get(rooms.idFromName(LIVE_ROOM));
}

/** Their access changed, or they signed out: closes their live connections. Open tabs ask again. */
export async function kickLive(env: Record<string, unknown>, userId: string): Promise<void> {
	try {
		await liveRoom(env)?.kick(userId);
	} catch (err) {
		// The change itself is done, and seats expire on their own (`SEAT_MS`).
		console.error('kitcms: could not close live editing connections', err);
	}
}

type Rule = (args: object) => unknown;

/** Runs a field rule without content. `unsure`: its answer depends on the content. */
async function fieldRule(rule: Rule | undefined, req: KitcmsReq, id: string): Promise<'yes' | 'no' | 'unsure'> {
	if (!rule) return 'yes';
	let asked = false;
	const args = {
		req,
		id,
		get data() {
			asked = true;
			return {};
		},
		get siblingData() {
			asked = true;
			return {};
		},
	};
	try {
		const ok = (await rule(args)) === true;
		return asked ? 'unsure' : ok ? 'yes' : 'no';
	} catch {
		return asked ? 'unsure' : 'no';
	}
}

/** The config paths this user may not read, or may not change. */
export async function fieldLimits(
	col: SanitizedCollection,
	req: KitcmsReq,
	id: string,
): Promise<Pick<Place, 'hidden' | 'unsure' | 'locked'>> {
	const out = { hidden: [] as string[], unsure: [] as string[], locked: [] as string[] };
	const walk = async (fields: readonly SanitizedField[], prefix: string): Promise<void> => {
		for (const field of fields) {
			const path = prefix + field.name;
			const read = await fieldRule(field.access?.read as Rule | undefined, req, id);
			if (read === 'no') {
				out.hidden.push(path);
				out.locked.push(path);
				continue;
			}
			// An `afterRead` hook may also hold something back from this person.
			if (read === 'unsure' || (field.hooks?.afterRead?.length ?? 0) > 0) out.unsure.push(path);
			const builtIn =
				prefix === '' &&
				((col.upload && (UPLOAD_FIELDS as readonly string[]).includes(field.name)) ||
					(col.auth && ['role', 'emailVerified'].includes(field.name) && !field.access?.update && !isAdmin(req.user)));
			if (builtIn || (await fieldRule(field.access?.update as Rule | undefined, req, id)) !== 'yes') {
				out.locked.push(path);
				continue;
			}
			if (field.type === 'group' || field.type === 'array') await walk(field.fields, `${path}.`);
			if (field.type === 'blocks') for (const b of field.blocks) await walk(b.fields, `${path}.${b.slug}.`);
		}
	};
	await walk(col.fields, '');
	return out;
}

export interface LiveTarget {
	section: string;
	/** Set for an open edit form. */
	id?: string;
}

const hasDrafts = (col: SanitizedCollection) => col.versions !== false && col.versions.drafts !== false;

/** Everything the room needs to know about one person at one place. `cms` acts as that person. */
export async function liveGrant(input: {
	config: SanitizedConfig;
	cms: Cms;
	req: KitcmsReq;
	person: Grant['person'];
	target: LiveTarget | null;
	readOnly: boolean;
}): Promise<{ grant: Grant; updatedAt?: string }> {
	const { config, cms, req, target } = input;
	const sections = [...config.collections, ...config.globals];
	const sees: Grant['sees'] = {};
	await Promise.all(
		sections.map(async (col) => {
			if (!(await collectionEntitled(col))) return;
			const read = await collectionAccess(col, 'read', { req });
			if (read === false) return;
			// The title comes from the draft, which only people who may edit can read.
			const titled = read === true && (!hasDrafts(col) || (await collectionAccess(col, 'update', { req })) === true);
			sees[col.slug] = titled ? 2 : 1;
		}),
	);
	const grant: Grant = { person: input.person, sees };
	const col = sections.find((c) => c.slug === target?.section);
	if (!target || !col || !sees[col.slug]) return { grant };
	grant.at = { section: col.slug, edit: false, hidden: [], unsure: [], locked: [] };
	const id = target.id;
	if (id === undefined) return { grant };

	const isGlobal = col.kind === 'global';
	const doc = (await (isGlobal
		? cms.findGlobal(col.globalSlug as never, { draft: true })
		: cms.findByID(col.slug, id, { draft: true })
	).catch((err: unknown) => {
		if (isKitcmsError(err)) return null;
		throw err;
	})) as Record<string, unknown> | null;
	if (!doc) return { grant };

	const update = await collectionAccess(col, 'update', { req, id });
	const edit =
		!input.readOnly &&
		(update === true ||
			(update !== false &&
				!isGlobal &&
				(await cms.count(col.slug, { where: mergeWhere({ id: { equals: id } }, update), overrideAccess: true })) === 1));
	const title = doc[col.admin.useAsTitle];
	const titleField = col.fields.find((f) => f.name === col.admin.useAsTitle);
	grant.at = {
		section: col.slug,
		id,
		// Others may not be allowed to read the title field: then they get the page without its name.
		...(typeof title === 'string' && title && !titleField?.access?.read ? { title: title.slice(0, 120) } : {}),
		edit,
		...(await fieldLimits(col, req, id)),
	};
	return { grant, ...(typeof doc.updatedAt === 'string' ? { updatedAt: doc.updatedAt } : {}) };
}
