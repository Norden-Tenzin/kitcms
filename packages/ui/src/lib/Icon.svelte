<script lang="ts" module>
	export type IconName =
		| 'chevron-down'
		| 'chevron-right'
		| 'chevrons-down-up'
		| 'chevrons-up-down'
		| 'arrow-up'
		| 'arrow-down'
		| 'plus'
		| 'copy'
		| 'trash'
		| 'grip'
		| 'monitor'
		| 'smartphone'
		| 'maximize'
		| 'minimize'
		| 'panel-left'
		| 'search'
		| 'log-out'
		| 'menu';
</script>

<script lang="ts">
	// The admin's icons: shapes from Lucide (https://lucide.dev, ISC licence), inlined so kitcms has no icon
	// dependency. Decorative: the button around an icon carries the accessible name.
	let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg
	class="kc-icon"
	xmlns="http://www.w3.org/2000/svg"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if name === 'chevron-down'}
		<path d="m6 9 6 6 6-6" />
	{:else if name === 'chevron-right'}
		<path d="m9 18 6-6-6-6" />
	{:else if name === 'chevrons-down-up'}
		<path d="m7 20 5-5 5 5" /><path d="m7 4 5 5 5-5" />
	{:else if name === 'chevrons-up-down'}
		<path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" />
	{:else if name === 'arrow-up'}
		<path d="m5 12 7-7 7 7" /><path d="M12 19V5" />
	{:else if name === 'arrow-down'}
		<path d="M12 5v14" /><path d="m19 12-7 7-7-7" />
	{:else if name === 'plus'}
		<path d="M5 12h14" /><path d="M12 5v14" />
	{:else if name === 'copy'}
		<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path
			d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"
		/>
	{:else if name === 'trash'}
		<path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path
			d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"
		/>
	{:else if name === 'grip'}
		<circle cx="9" cy="12" r="1" /><circle cx="9" cy="5" r="1" /><circle
			cx="9"
			cy="19"
			r="1"
		/><circle cx="15" cy="12" r="1" /><circle cx="15" cy="5" r="1" /><circle
			cx="15"
			cy="19"
			r="1"
		/>
	{:else if name === 'monitor'}
		<rect width="20" height="14" x="2" y="3" rx="2" /><path d="M8 21h8" /><path d="M12 17v4" />
	{:else if name === 'smartphone'}
		<rect width="14" height="20" x="5" y="2" rx="2" ry="2" /><path d="M12 18h.01" />
	{:else if name === 'maximize'}
		<path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" />
	{:else if name === 'minimize'}
		<path d="M4 14h6v6" /><path d="M20 10h-6V4" /><path d="M14 10l7-7" /><path d="M3 21l7-7" />
	{:else if name === 'panel-left'}
		<rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" />
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
	{:else if name === 'log-out'}
		<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path
			d="M21 12H9"
		/>
	{:else if name === 'menu'}
		<path d="M4 12h16" /><path d="M4 6h16" /><path d="M4 18h16" />
	{/if}
</svg>

<style>
	.kc-icon {
		flex: none;
		display: block;
	}
</style>
