// THE LIVE PREVIEW CONTRACT (plan §13.5, Decision 23).
//
// Preview components are browser code; the kitcms config is server code. So previews are
// registered in a client-safe file, `src/kitcms.admin.ts`, and handed to `<Admin admin={...}>`
// by the generated `+page.svelte`:
//
//   // src/kitcms.admin.ts
//   import { defineAdmin } from '@kitcms/ui';
//   export default defineAdmin({
//     previews: {
//       collections: { pages: () => import('#lib/previews/Page.svelte') },
//       globals: { site: () => import('#lib/previews/Site.svelte') },
//       blocks: { hero: () => import('#lib/blocks/Hero.svelte') },
//     },
//   });
//
// Components are loaded lazily (dynamic import), only on edit views that need them.
//
// Props:
// - collection/global preview: `{ doc }`, the LIVE form state of the document (a Svelte `$state`
//   object: it updates on every keystroke, with no delay). Read-only by contract: never write it.
// - block preview: `{ block, doc }`: the block's live values (with `id` and `blockType`) and the
//   whole document's live values.
// Relationship/upload values are ids. Resolve them with `useRelation(collection, () => id)`.
//
// The edit view shows the preview pane when the collection/global has a preview, or when any
// `blocks` field of the document has a block with a preview (a default preview then renders the
// blocks in order, using each block's component, and a labelled placeholder for the others).
// Previews render inside `.kitcms-preview`, in an iframe whose viewport is 1280px (desktop) or 390px
// (mobile), scaled down to fit the pane, so the site's own `@media` queries apply; a full-screen
// toggle shows it at full size. The components still run in the admin page (the rendered element is
// moved into the iframe, and the page's stylesheets are mirrored there), so they read the live form
// state directly. Site CSS that previews need must be imported by the preview components themselves
// and should be scoped (Svelte component styles are). Clicks inside the preview don't reach Svelte
// event handlers: previews are for looking at.

import type { Component } from 'svelte';
import type { CollectionSlug, GlobalSlug, RegisteredConfig } from '@kitcms/core';
import type { ClientField } from '@kitcms/core/client';

/** A lazily imported Svelte component (`() => import('./X.svelte')`). */
export type LazyComponent<Props extends Record<string, unknown>> = () => Promise<{
	default: Component<Props>;
}>;

/** Live form values of a document (partial while editing). */
export type PreviewDoc = Record<string, unknown>;

export interface DocPreviewProps {
	/** The live form state. Read-only. */
	doc: PreviewDoc;
	[key: string]: unknown;
}

export interface BlockPreviewProps {
	/** The block's live values: `{ id, blockType, ...fields }`. Read-only. */
	block: PreviewDoc & { id?: string; blockType: string };
	/** The whole document's live values. Read-only. */
	doc: PreviewDoc;
	[key: string]: unknown;
}

type Slugs<S> = string extends S ? string : S & string;

export interface AdminPreviews {
	collections?: Partial<Record<Slugs<CollectionSlug<RegisteredConfig>>, LazyComponent<DocPreviewProps>>>;
	globals?: Partial<Record<Slugs<GlobalSlug<RegisteredConfig>>, LazyComponent<DocPreviewProps>>>;
	/** By block slug (shared by every `blocks` field that uses the block). */
	blocks?: Record<string, LazyComponent<BlockPreviewProps>>;
}

/**
 * Props of a custom field component (a field's `admin.component`, registered under `fields` in
 * `src/kitcms.admin.ts`). It edits `value` through `bind:value`; kitcms renders the label, description and
 * error around it and submits the value (JSON for json fields, the plain value otherwise).
 */
export interface CustomFieldProps {
	field: ClientField;
	/** The field's dot path: its error key. */
	path: string;
	/** The `id` for the component's main input, which the field's label points at. */
	id: string;
	/** `$bindable()`: the field's live value. */
	value: unknown;
	/** The user may not change the document: show the value without editing it. */
	readOnly: boolean;
	[key: string]: unknown;
}

/** Client-side admin options. Everything here is shipped to the browser. */
export interface AdminClientConfig {
	previews?: AdminPreviews;
	/** Custom field components, by the name a field's `admin.component` gives (loaded on the edit views that use them). */
	fields?: Record<string, LazyComponent<CustomFieldProps>>;
}

/** Declares the client-side admin options in `src/kitcms.admin.ts` (identity at runtime). */
export function defineAdmin(config: AdminClientConfig): AdminClientConfig {
	return config;
}
