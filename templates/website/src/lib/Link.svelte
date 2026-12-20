<script lang="ts">
	import { safeHref } from '@kitcms/core/richtext';
	import type { HTMLAnchorAttributes } from 'svelte/elements';

	// For hrefs that come from the CMS (editors type them), which can't be typed routes.
	// `safeHref` drops `javascript:` and similar, so a link can never run a script.
	let { href: raw, class: className, children, ...rest }: HTMLAnchorAttributes = $props();
	const href = $derived(safeHref(raw) ?? undefined);
	const external = $derived(/^https?:\/\//i.test(href ?? ''));
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a {href} class={className} rel={external ? 'noopener' : undefined} {...rest}>{@render children?.()}</a>
