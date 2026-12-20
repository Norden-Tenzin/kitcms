<script lang="ts">
	import '../site.css';
	import DeployButton from '../DeployButton.svelte';
	import InstallCommand from '../InstallCommand.svelte';
	import Link from '../Link.svelte';
	import { starterReady } from '../starter';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'hero'> } = $props();
	const deploy = $derived(Boolean(block.deployButton) && starterReady);
</script>

<section class="hero">
	<div class="container layout">
		<h1>{block.heading ?? ''}</h1>
		<div class="side">
			{#if block.subheading}<p class="sub">{block.subheading}</p>{/if}
			{#if block.installCommand}<div class="cmd"><InstallCommand command={block.installCommand} /></div>{/if}
			<div class="actions">
				{#if deploy}<DeployButton />{/if}
				{#if block.primary?.label && block.primary.href}
					<!-- Beside the deploy button, the primary link is a plain link. -->
					<Link href={block.primary.href} class={deploy ? 'plain' : 'btn big'}>{deploy ? `Or ${block.primary.label.charAt(0).toLowerCase()}${block.primary.label.slice(1)}` : block.primary.label}</Link>
				{/if}
				{#if !deploy && block.secondary?.label && block.secondary.href}
					<Link href={block.secondary.href} class="btn big secondary">{block.secondary.label}</Link>
				{/if}
			</div>
			{#if block.eyebrow}<p class="note muted">{block.eyebrow}</p>{/if}
		</div>
	</div>
</section>

<style>
	.hero {
		padding-block: clamp(2.25rem, 4.2vw, 4rem) clamp(2.25rem, 3.6vw, 3.25rem);
	}
	.layout {
		display: grid;
		gap: 1.75rem 4rem;
	}
	h1 {
		margin: 0;
		font-size: clamp(2.1rem, 0.2rem + 6.2vw, 5.875rem);
		line-height: 0.98;
		letter-spacing: -0.045em;
	}
	.sub {
		max-width: 30rem;
		margin-bottom: 1.4rem;
		font-size: 1.25rem;
		line-height: 1.5;
	}
	.cmd {
		margin-bottom: 1.25rem;
	}
	.side :global(.btn.big) {
		min-height: 3.5rem;
		font-size: 1.125rem;
	}
	.side :global(.plain) {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		font-weight: 650;
	}
	.note {
		margin: 0.75rem 0 0;
		font-size: 0.9375rem;
	}
	@media (min-width: 64rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr) minmax(0, 21.5rem);
		}
	}
</style>
