// Types for the virtual module served by `build/docs.ts` (Node, build time only).
declare module 'virtual:kitcms-docs' {
	export interface DocsNavPage {
		slug: string;
		path: string;
		title: string;
		description: string;
	}
	export interface DocsNavSection {
		slug: string;
		title: string;
		pages: DocsNavPage[];
	}
	export interface DocsTocItem {
		depth: 2 | 3;
		id: string;
		text: string;
	}
	export interface DocsLink {
		path: string;
		title: string;
	}
	export interface DocsPage {
		title: string;
		description: string;
		/** Rendered at build time. Trusted: it comes from files in this repository. */
		html: string;
		toc: DocsTocItem[];
		/** Repo-relative path, for "Edit this page on GitHub". */
		file: string;
		prev?: DocsLink;
		next?: DocsLink;
	}
	export const nav: DocsNavSection[];
	export const pages: Record<string, DocsPage>;
}

declare module 'virtual:kitcms-releases' {
	export interface Release {
		version: string;
		title: string;
		summary: string;
		/** `YYYY-MM-DD`, or null when it is not released yet. */
		date: string | null;
		highlights: { title: string; text: string }[];
		/** Rendered at build time. Trusted: it comes from files in this repository. */
		html: string;
	}
	/** Newest first. */
	export const releases: Release[];
}

declare module 'virtual:kitcms-latest-release' {
	/** Only what the landing page shows. */
	export const latest: { version: string; highlights: { title: string; text: string }[] } | null;
}
