// Who may create the first admin. SECURITY-CRITICAL: until a user exists, /admin/create-first-user is
// open to whoever finds the site. The Worker secret KITCMS_SETUP_TOKEN closes that gap: the form then
// asks for it. `admin.requireSetupToken` refuses the form while the secret is missing, for sites that are
// public before their owner has seen them (the one-click template).
import type { KitcmsInternals } from '../sveltekit/index';
import type { RateRule } from './rate-limit';
import { tokensEqual } from './tokens-equal';

export const SETUP_TOKEN_SECRET = 'KITCMS_SETUP_TOKEN';
export const SETUP_TOKEN_MIN_LENGTH = 16;
export const SETUP_TOKEN_RULE: RateRule = { max: 5, window: 60 };

/** `open`: no token needed. `token`: the form asks for it. `missing`: nobody can create the first admin yet. */
export type SetupState = 'open' | 'token' | 'missing';

function secretOf(env: Record<string, unknown>): string {
	const value = env[SETUP_TOKEN_SECRET];
	return typeof value === 'string' ? value.trim() : '';
}

/** `dev`: under `vite dev` the requirement is off, because only this computer reaches it. A secret still counts. */
export function setupState(k: Pick<KitcmsInternals, 'config' | 'env'>, dev: boolean): SetupState {
	const secret = secretOf(k.env);
	if (secret.length >= SETUP_TOKEN_MIN_LENGTH) return 'token';
	// Too short to protect anything: refuse, rather than quietly leave the site open.
	if (secret) return 'missing';
	return k.config.admin.requireSetupToken && !dev ? 'missing' : 'open';
}

/** Compares in constant time. Only call it when the state is `token`. */
export function isSetupToken(env: Record<string, unknown>, given: unknown): Promise<boolean> {
	return tokensEqual(typeof given === 'string' ? given.trim() : '', secretOf(env));
}
