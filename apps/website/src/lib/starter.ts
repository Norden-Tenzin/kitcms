// The one-click "Deploy to Cloudflare" button (Decision 52).
import { dev } from '$app/env';
import { GITHUB } from './site-defaults';

/** Opens Cloudflare's deploy page, which copies `templates/starter` into the visitor's own account. */
export const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${GITHUB}/tree/main/templates/starter`;

/**
 * Is `templates/starter` on GitHub's main branch? It is generated after 0.2.0 is on npm, and the button
 * fails until then. While this is false the built site shows the quickstart instead; `vite dev` always
 * shows the button, to see the final page. Set it to `true` once the button was tried for real.
 */
const STARTER_PUBLISHED = false;

export const starterReady: boolean = STARTER_PUBLISHED || dev;

export const QUICKSTART = '/docs/getting-started/quickstart';
