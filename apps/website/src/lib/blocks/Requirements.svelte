<script lang="ts">
	import '../site.css';
	import Link from '../Link.svelte';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'requirements'> } = $props();
</script>

<section class="section requirements">
	<div class="container">
		<header>
			{#if block.title}<h2>{block.title}</h2>{/if}
			{#if block.intro}<p class="lead">{block.intro}</p>{/if}
		</header>
		<ul class="list">
			{#each block.items ?? [] as item, i (item?.id ?? i)}
				<li>
					<h3>{item?.name ?? ''}</h3>
					<div>
						{#if item?.why}<p class="why">{item.why}</p>{/if}
						{#if item?.href}<Link href={item.href} class="more">Learn more</Link>{/if}
					</div>
				</li>
			{/each}
		</ul>
	</div>
</section>

<style>
	.requirements {
		background: var(--slab);
		color: var(--slab-fg);
	}
	header {
		margin-bottom: clamp(2rem, 1rem + 2.5vw, 3rem);
	}
	header :global(.lead) {
		max-width: 38rem;
		color: var(--slab-fg);
	}
	.list {
		display: grid;
		gap: 1.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		align-items: baseline;
		gap: 0.25rem 3rem;
	}
	h3 {
		margin: 0;
		color: #ff6a38;
		font-size: clamp(2rem, 4.6vw, 4rem);
		font-weight: 700;
		letter-spacing: -0.035em;
		line-height: 1.05;
	}
	.why {
		margin: 0;
		font-size: 1.1875rem;
	}
	li :global(.more) {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		font-weight: 650;
	}
	.requirements :global(a:focus-visible) {
		outline-color: #fff;
	}
	@media (min-width: 64rem) {
		li {
			grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		}
	}
</style>
