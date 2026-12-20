<script lang="ts">
	// Around a field someone else is in: their colour and name on it, and the offer to take over.
	// The field itself is `inert` (see ../fields/FieldShell.svelte): it can't be focused, but it is still
	// submitted with the form.
	import { tick } from 'svelte';
	import { textOn, type LiveSeat } from '@kitcms/core/client';
	import type { LiveDoc } from './doc.svelte';

	let { doc, seat, path, label, ontake }: { doc: LiveDoc; seat: LiveSeat; path: string; label: string; ontake: () => void } = $props();

	let asking = $state(false);
	let since = $state('');
	let cover = $state<HTMLButtonElement>();
	let takeButton = $state<HTMLButtonElement>();

	function ask() {
		const minutes = Math.floor((Date.now() - doc.typed(seat)) / 60_000);
		since = minutes < 1 ? 'less than a minute ago' : minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
		asking = true;
		void tick().then(() => takeButton?.focus());
	}
	function cancel() {
		asking = false;
		cover?.focus();
	}
	const name = $derived(doc.isMe(seat) ? 'You, in another tab' : seat.name);
</script>

<span class="ring" style:border-color={seat.color}></span>
<span class="tag" style:background={seat.color} style:color={textOn(seat.color)} data-testid="holder">{name}</span>
<button type="button" class="cover" aria-label="{label}: {name} is editing this" aria-expanded={asking} bind:this={cover} onclick={ask}></button>
{#if asking}
	<div
		class="kc-card ask"
		role="dialog"
		tabindex="-1"
		aria-label="{name} is editing this"
		onkeydown={(e) => {
			if (e.key !== 'Escape') return;
			e.stopPropagation();
			cancel();
		}}
	>
		<strong>{doc.isMe(seat) ? 'You are editing this in another tab' : `${seat.name} is editing this`}</strong>
		<span class="kc-muted">Last typed {since}</span>
		<span class="buttons">
			<button type="button" class="kc-btn" bind:this={takeButton} onclick={() => { doc.take(path); ontake(); }}>Take over</button>
			<button type="button" class="kc-btn kc-btn--ghost" onclick={cancel}>Cancel</button>
		</span>
	</div>
{/if}

<style>
	.ring {
		position: absolute;
		inset: -3px;
		border: 2px solid;
		border-radius: calc(var(--kc-radius) + 2px);
		pointer-events: none;
	}
	.tag {
		position: absolute;
		z-index: 2;
		top: -0.7rem;
		right: 0.6rem;
		max-width: 70%;
		padding: 0 0.45rem;
		border-radius: 999px;
		font-size: 0.6875rem;
		font-weight: 600;
		line-height: 1.2rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		pointer-events: none;
	}
	.cover {
		position: absolute;
		z-index: 1;
		inset: 0;
		border: 0;
		padding: 0;
		background: none;
		cursor: pointer;
	}
	.ask {
		position: absolute;
		z-index: 20;
		top: calc(100% + 0.4rem);
		left: 0;
		display: grid;
		gap: 0.15rem;
		padding: 0.75rem;
		min-width: 15rem;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.15);
	}
	.buttons {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.5rem;
	}
</style>
