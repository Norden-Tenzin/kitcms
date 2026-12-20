<script lang="ts">
	import '../site.css';
	import DeployButton from '../DeployButton.svelte';
	import InstallCommand from '../InstallCommand.svelte';
	import Link from '../Link.svelte';
	import { starterReady } from '../starter';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'cta'> } = $props();
	const deploy = $derived(Boolean(block.deployButton) && starterReady);
</script>

<section class="cta">
	<div class="container">
		<h2>{block.heading ?? ''}</h2>
		{#if block.text}<p class="lead">{block.text}</p>{/if}
		{#if block.installCommand}<div class="cmd"><InstallCommand command={block.installCommand} /></div>{/if}
		<div class="actions">
			{#if deploy}<DeployButton inverted />{/if}
			{#if block.primary?.label && block.primary.href}
				<Link href={block.primary.href} class={deploy ? 'plain' : 'btn inv'}>{block.primary.label}</Link>
			{/if}
			{#if block.secondary?.label && block.secondary.href}
				<Link href={block.secondary.href} class="plain">{block.secondary.label}</Link>
			{/if}
		</div>
	</div>
</section>

<style>
	/* A whole field of the brand orange. Only the large heading is white; small text is dark. */
	.cta {
		padding-block: var(--section);
		background: var(--brand);
		color: var(--brand-ink);
	}
	h2 {
		margin-bottom: 0.4em;
		color: #fff;
		font-size: clamp(2.5rem, 7vw, 6.25rem);
		letter-spacing: -0.04em;
	}
	.lead {
		max-width: 34rem;
		color: var(--brand-ink);
		font-weight: 500;
	}
	.cmd {
		margin-block: 2rem 1.25rem;
	}
	.actions {
		align-items: center;
		gap: 0.75rem 1.75rem;
	}
	.cta :global(.btn.inv) {
		min-height: 3.75rem;
		background: #fff;
		color: var(--brand-ink);
		font-size: 1.1875rem;
	}
	.cta :global(.plain) {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		font-size: 1.1875rem;
		font-weight: 700;
	}
	.cta :global(a:focus-visible),
	.cta :global(button:focus-visible) {
		outline-color: var(--brand-ink);
	}
</style>
