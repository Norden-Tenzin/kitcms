import { releases } from 'virtual:kitcms-releases';
import type { PageServerLoad } from './$types';

// Release notes are Markdown in `src/releases/`, rendered at build time (`build/docs.ts`), so a release
// and its notes ship in one commit and nothing is read from D1.
export const prerender = true;

export const load: PageServerLoad = () => ({ releases });
