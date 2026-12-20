// The Better Auth HTTP allowlist (security: one pipeline for user writes).
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ building: false, dev: false }));
vi.mock('$app/paths', () => ({ base: '', resolve: (p: string) => p }));
vi.mock('$app/server', () => ({ getRequestEvent: () => undefined }));
const handler = vi.fn(async () => new Response('better-auth'));
vi.mock('better-auth/svelte-kit', () => ({ svelteKitHandler: handler, sveltekitCookies: () => ({}) }));
vi.mock('./better-auth', () => ({ getAuth: () => ({}), getD1: () => ({}) }));
const limit = vi.fn<(...args: unknown[]) => Promise<{ allowed: boolean; retryAfter: number }>>(async () => ({ allowed: true, retryAfter: 0 }));
vi.mock('./rate-limit', () => ({ checkSignInRateLimit: limit }));
vi.mock('../schema/drizzle', () => ({ getTables: () => ({}) }));

const { handleAuthRoute, PUBLIC_AUTH_PATHS } = await import('./module');

const call = (path: string, init: RequestInit = {}) => {
	const request = new Request(`http://x${path}`, init);
	return handleAuthRoute({ url: new URL(request.url), request } as never, () => new Response('next'), {} as never);
};

describe('handleAuthRoute allowlist', () => {
	it('serves sign-in, sign-out and session endpoints', async () => {
		for (const p of PUBLIC_AUTH_PATHS) {
			handler.mockClear();
			await call(`/api/auth${p}`);
			expect(handler).toHaveBeenCalledOnce();
		}
	});
	it('limits sign-in per email and per IP, and can not be fed another encoding', async () => {
		const post = (body: BodyInit, type = 'application/json') =>
			call('/api/auth/sign-in/email', { method: 'POST', body, headers: { 'content-type': type, 'cf-connecting-ip': '1.2.3.4' } });
		const body = JSON.stringify({ email: 'a@x.co', password: 'p' });
		handler.mockClear();
		expect((await post(body)).status).toBe(200);
		expect(limit.mock.lastCall?.[2]).toEqual({ ip: '1.2.3.4', email: 'a@x.co' });
		limit.mockResolvedValueOnce({ allowed: false, retryAfter: 42 });
		const refused = await post(body);
		expect(refused.status).toBe(429);
		expect(refused.headers.get('retry-after')).toBe('42');
		expect((await post('email=a%40x.co&password=p', 'application/x-www-form-urlencoded')).status).toBe(415);
		expect((await post('{"password":"p"}')).status).toBe(400);
		expect(handler).toHaveBeenCalledOnce();
	});
	it('404s every endpoint that writes users or accounts', async () => {
		for (const p of [
			'/update-user',
			'/change-email',
			'/change-password',
			'/delete-user',
			'/sign-up/email',
			'/reset-password',
			'/request-password-reset',
			'/link-social',
			'/sign-in/social',
			'/verify-password',
			'/some-future-endpoint',
			'',
		]) {
			handler.mockClear();
			const res = await call(`/api/auth${p}`);
			expect(res.status, p).toBe(404);
			expect(handler).not.toHaveBeenCalled();
		}
	});
});
