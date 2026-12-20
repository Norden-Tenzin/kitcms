// The lazy auth module: `kitcms.handle` imports it only for base-relative /admin* and /api* paths
// (Decision 18), so public routes never evaluate Better Auth.
import { building } from '$app/env';
import type { RequestEvent } from '@sveltejs/kit';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import type { KitcmsInternals, KitcmsSession, KitcmsUser } from '../sveltekit/index';
import { drizzle } from 'drizzle-orm/d1';
import { getTables } from '../schema/drizzle';
import { AUTH_TABLES } from '../schema/spec';
import { getAuth, getD1 } from './better-auth';
import { checkSignInRateLimit, type AuthDb } from './rate-limit';
import { toAuthSession, toKitcmsUser } from './session';

import { basePath } from '../sveltekit/base';
import { stripBase } from '../sveltekit/paths';

export { isAuthPath } from '../sveltekit/paths';

/**
 * Better Auth endpoints reachable over HTTP. An ALLOWLIST (not Better Auth's `disabledPaths`
 * denylist), so endpoints added by future Better Auth versions stay closed. Everything that
 * writes user/account data (update-user, change-email, change-password, delete-user, reset flows,
 * social linking, ...) must go through the kitcms pipeline and admin actions instead (one
 * pipeline, see CONTRIBUTING.md). `sign-in/email` keeps Better Auth's D1 rate limit.
 */
export const PUBLIC_AUTH_PATHS: ReadonlySet<string> = new Set([
	'/sign-in/email',
	'/sign-out',
	'/get-session',
	'/list-sessions',
	'/revoke-session',
	'/revoke-sessions',
	'/revoke-other-sessions',
	'/ok',
	'/error',
]);

/**
 * The admin form's sign-in limits (per IP and per email) on the raw endpoint too: Better Auth only counts
 * per IP, so one account could be attacked from many addresses. JSON only, so the email can't be hidden
 * from this check in another encoding.
 */
async function limitSignIn(request: Request, k: KitcmsInternals): Promise<Response | null> {
	const refuse = (status: number, message: string, headers?: Record<string, string>) =>
		Response.json({ message }, { status, headers: { 'cache-control': 'no-store', ...headers } });
	if (request.method !== 'POST') return null;
	const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
	if (type !== 'application/json') return refuse(415, 'Content-Type must be application/json.');
	const body = (await request.clone().json().catch(() => null)) as { email?: unknown } | null;
	if (typeof body?.email !== 'string') return refuse(400, 'An email is required.');
	const limit = await checkSignInRateLimit(
		drizzle(getD1(k)) as unknown as AuthDb,
		getTables(k.config)[AUTH_TABLES.rateLimit]!,
		{ ip: request.headers.get('cf-connecting-ip'), email: body.email },
	);
	return limit.allowed ? null : refuse(429, 'Too many attempts. Try again later.', { 'retry-after': String(limit.retryAfter) });
}

/** Serves the allowed `<base>/api/auth/*` endpoints with Better Auth; everything else is a 404. */
export async function handleAuthRoute(
	event: RequestEvent,
	resolve: (event: RequestEvent) => Response | Promise<Response>,
	k: KitcmsInternals,
): Promise<Response> {
	const path = stripBase(event.url.pathname, basePath(event.url));
	const sub = path?.slice('/api/auth'.length).replace(/\/+$/, '') ?? '';
	if (!PUBLIC_AUTH_PATHS.has(sub)) {
		return Response.json({ error: 'Not found.' }, { status: 404 });
	}
	if (sub === '/sign-in/email') {
		const refused = await limitSignIn(event.request, k);
		if (refused) return refused;
	}
	const auth = getAuth(k, event.url);
	return svelteKitHandler({ auth, event, resolve, building });
}

/** The session behind the request's cookie, or `null`. One D1 read (none within a cookie-cache window). */
export async function resolveSession(
	event: RequestEvent,
	k: KitcmsInternals,
): Promise<{ user: KitcmsUser; session: KitcmsSession } | null> {
	const auth = getAuth(k, event.url);
	const result = await auth.api.getSession({ headers: event.request.headers });
	if (!result) return null;
	return {
		user: toKitcmsUser(result.user as Record<string, unknown>, k.config.authCollection),
		session: toAuthSession(result.session as Record<string, unknown>),
	};
}
