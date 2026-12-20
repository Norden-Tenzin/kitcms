<script lang="ts">
	// Your own colour, in the account menu: the browser's picker and a hex box. Any colour goes, also one
	// that someone else has.
	import { isLiveColor } from '@kitcms/core/client';
	import type { Live } from './live.svelte';

	let { live }: { live: Live } = $props();
	let failed = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** Shows at once; saved when the picker rests, because dragging in it reports every colour on the way. */
	function pick(color: string) {
		if (!live.me) return;
		live.me = { ...live.me, color };
		clearTimeout(timer);
		timer = setTimeout(async () => (failed = !(await live.setColor(color))), 400);
	}
</script>

{#if live.me}
	<div class="color">
		<input
			type="color"
			class="picker"
			aria-label="Your colour"
			value={live.me.color}
			oninput={(e) => pick(e.currentTarget.value)}
		/>
		<span class="text">
			Your colour
			<span class="kc-muted" role={failed ? 'alert' : undefined}>{failed ? 'Not saved. Try again.' : 'Others see it where you type'}</span>
		</span>
		<input
			class="kc-input hex"
			type="text"
			maxlength={7}
			spellcheck="false"
			aria-label="Your colour, hex"
			value={live.me.color}
			onchange={(e) => {
				const typed = e.currentTarget.value.trim();
				if (isLiveColor(typed)) pick(typed.toLowerCase());
				else e.currentTarget.value = live.me?.color ?? '';
			}}
		/>
	</div>
{/if}

<style>
	.color {
		display: grid;
		grid-template-columns: 2.25rem minmax(0, 1fr);
		align-items: center;
		gap: 0.5rem 0.6rem;
		padding: 0.4rem 0.6rem 0.6rem;
		border-bottom: 1px solid var(--kc-border);
		margin-bottom: 0.25rem;
	}
	.picker {
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
		border: 1px solid var(--kc-border);
		border-radius: var(--kc-radius);
		background: none;
		cursor: pointer;
		overflow: hidden;
		appearance: none;
	}
	/* The browser's swatch has its own inset and border: the colour fills the whole square instead. */
	.picker::-webkit-color-swatch-wrapper {
		padding: 0;
	}
	.picker::-webkit-color-swatch {
		border: 0;
		border-radius: 0;
	}
	.picker::-moz-color-swatch {
		border: 0;
		border-radius: 0;
	}
	.text {
		display: grid;
		font-size: 0.8125rem;
		line-height: 1.35;
	}
	.text .kc-muted {
		font-size: 0.75rem;
	}
	.hex {
		grid-column: 1 / -1;
		font-family: ui-monospace, monospace;
	}
</style>
