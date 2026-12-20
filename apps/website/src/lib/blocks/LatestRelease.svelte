<script lang="ts">
	// The newest release's highlights, from `src/releases/*.md` (no editing needed at a release).
	import '../site.css';
	import { latest } from 'virtual:kitcms-latest-release';
	import Link from '../Link.svelte';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'latestRelease'> } = $props();
	const minor = $derived(latest?.version.replace(/\.0$/, '') ?? '');
</script>

{#if latest}
	<section class="section">
		<div class="container layout">
			<div>
				<h2>{block.title || 'New in'} {minor}</h2>
				<Link href="/whats-new" class="all">All releases and upgrade guides</Link>
			</div>
			<ul>
				{#each latest.highlights as item (item.title)}
					<li><strong>{item.title}</strong><span>{item.text}</span></li>
				{/each}
			</ul>
		</div>
	</section>
{/if}

<style>
	.layout {
		display: grid;
		gap: 2rem 4.5rem;
	}
	.layout :global(.all) {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--accent);
		font-weight: 650;
	}
	ul {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.75rem;
		padding: 1.375rem 1.625rem;
		border-radius: 0.75rem;
		background: var(--surface);
	}
	strong {
		flex: 0 0 11.25rem;
		font-size: 1.1875rem;
		font-weight: 700;
	}
	li span {
		flex: 1 1 18rem;
	}
	@media (min-width: 64rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
		}
	}
</style>
