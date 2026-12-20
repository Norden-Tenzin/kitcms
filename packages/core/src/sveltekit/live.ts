// POST /api/admin/live        { path, seat? }  → joins the live room (a ticket for the WebSocket), or moves
//                                                an open tab (`seat`) to another admin page
// POST /api/admin/live/color  { color }        → changes your own colour
// `path` is the admin path (`collections/posts/<id>`). The caller (./api.ts) checked the session, admin
// access and Origin; what the person may see there is decided in ../live/server.ts.
import type { RequestEvent } from '@sveltejs/kit';
import { AUTH_COLOR } from '../config/sanitized';
import { isLiveColor, pickLiveColor } from '../live/protocol';
import { liveGrant, liveRoom, type LiveTarget } from '../live/server';
import { isReadOnly } from '../runtime';
import { matchAdminRoute } from './admin';
import type { KitcmsInternals } from './index';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

/** The user's colour. The first time, one that is far from the colours already in use. */
async function colorOf(k: KitcmsInternals, userId: string): Promise<string> {
	const slug = k.config.authCollection;
	const { docs } = await k.cms.find(slug, { limit: 500, pagination: false, overrideAccess: true });
	const colors = new Map(docs.map((d) => [d.id, (d as Record<string, unknown>)[AUTH_COLOR]]));
	const mine = colors.get(userId);
	if (isLiveColor(mine)) return mine;
	const color = pickLiveColor([...colors.values()]);
	// Not saved (read-only site, a hook that refuses): they get one again next time.
	await saveColor(k, userId, color).catch((err: unknown) => console.warn('kitcms: could not save the editor colour', err));
	return color;
}

/** Their own colour only, so it needs no access to the users collection. */
const saveColor = (k: KitcmsInternals, userId: string, color: string) =>
	k.cms.update(k.config.authCollection, userId, { [AUTH_COLOR]: color }, { overrideAccess: true });

function targetOf(path: unknown): LiveTarget | null {
	const route = typeof path === 'string' ? matchAdminRoute(path) : null;
	if (!route) return null;
	if (route.view === 'edit') return { section: route.collection, id: route.id };
	if (route.view === 'global') return { section: `_global_${route.global}`, id: route.global };
	if (route.view === 'versions') return { section: route.global !== undefined ? `_global_${route.global}` : route.collection! };
	if (route.view === 'list' || route.view === 'create') return { section: route.collection };
	return null;
}

export async function handleLive(event: RequestEvent, k: KitcmsInternals, rest: string[]): Promise<Response> {
	const room = liveRoom(k.env);
	const user = k.user!;
	if (!room || rest.length > 1) return json({ error: 'Not found.' }, 404);
	const body = (await event.request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400);

	if (rest[0] === 'color') {
		if (!isLiveColor(body.color)) return json({ error: 'Choose a colour like #1a7f5a.' }, 400);
		const color = body.color.toLowerCase();
		await saveColor(k, user.id, color);
		await room.recolor(user.id, color);
		return json({ color });
	}
	if (rest.length > 0) return json({ error: 'Not found.' }, 404);

	const seat = typeof body.seat === 'string' ? body.seat : undefined;
	const person = { id: user.id, name: user.name || user.email, color: await colorOf(k, user.id) };
	const cms = k.cmsFor(user, 'admin');
	const { grant, updatedAt } = await liveGrant({
		config: k.config,
		cms,
		req: { user, context: {}, cms, source: 'admin' },
		person,
		target: targetOf(body.path),
		readOnly: isReadOnly(k.env),
	});
	const common = { me: person, ...(updatedAt ? { updatedAt } : {}) };
	if (seat !== undefined) return json({ ...common, moved: await room.place(seat, user.id, grant) });
	return json({ ...common, ticket: await room.admit(grant) });
}
