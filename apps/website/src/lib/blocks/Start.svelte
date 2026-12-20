<script lang="ts">
	// The two ways to start. Until the starter template is published, only the terminal one.
	import '../site.css';
	import CopyButton from '../CopyButton.svelte';
	import DeployButton from '../DeployButton.svelte';
	import Link from '../Link.svelte';
	import { QUICKSTART, starterReady } from '../starter';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'start'> } = $props();
</script>

<section class="section start" id="start">
	<div class="container">
		<h2>{starterReady ? (block.title ?? '') : 'Start from your terminal'}</h2>
		<div class="ways" class:one={!starterReady}>
			{#if starterReady}
				<div class="way light">
					<h3>With one click</h3>
					<ol>
						<li>It copies the starter template into your GitHub or GitLab account.</li>
						<li>It creates the D1 database, the R2 bucket, the Durable Object and the Worker.</li>
						<li>You paste in two secrets. It deploys.</li>
						<li>Open /admin and create your account.</li>
					</ol>
					<div class="go"><DeployButton /></div>
					<p>Every push to your copy deploys again. Needs the Workers Paid plan.</p>
				</div>
			{/if}
			<div class="way slab">
				{#if starterReady}<h3>From your terminal</h3>{/if}
				<div class="code">
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<pre tabindex="0"><code>{block.commands ?? ''}</code></pre>
					<CopyButton text={block.commands ?? ''} describe="Copy the commands" />
				</div>
				<div class="go"><Link href={QUICKSTART} class="btn open">Open the quickstart</Link></div>
				<p>No Cloudflare account needed to try it on your machine.</p>
			</div>
		</div>
	</div>
</section>

<style>
	.start {
		padding-bottom: 0;
		scroll-margin-top: var(--header-h);
	}
	h2 {
		margin-bottom: clamp(1.75rem, 1rem + 2vw, 2.75rem);
	}
	h3 {
		margin: 0;
		font-size: 2rem;
		letter-spacing: -0.03em;
		line-height: 1.1;
	}
	.ways {
		display: grid;
		gap: 1rem;
	}
	.way {
		display: flex;
		flex-direction: column;
		gap: 1.75rem;
		min-width: 0;
		padding: clamp(1.375rem, 3vw, 2.75rem);
		border-radius: 0.75rem;
	}
	.way p {
		margin: 0;
	}
	.light {
		background: var(--surface);
	}
	.slab {
		background: var(--slab);
		color: var(--slab-fg);
	}
	ol {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding-left: 1.3em;
		font-size: 1.1875rem;
		line-height: 1.5;
	}
	li {
		padding-left: 0.3rem;
	}
	.go {
		margin-top: auto;
	}
	.slab :global(.open) {
		min-height: 4.25rem;
		padding-inline: 1.875rem;
		background: #fff;
		color: var(--brand-ink);
		font-size: 1.25rem;
		font-weight: 700;
	}
	.code {
		--copy-bg: #3a3a44;
		--copy-fg: #fff;
		display: flex;
		flex-wrap: wrap;
		align-items: start;
		justify-content: space-between;
		gap: 1rem;
	}
	pre {
		flex: 1 1 14rem;
		min-width: 0;
		margin: 0;
		overflow-x: auto;
		font-size: clamp(0.875rem, 0.7rem + 0.7vw, 1.0625rem);
		line-height: 1.75;
	}
	.slab :global(:focus-visible) {
		outline-color: #fff;
	}
	@media (min-width: 64rem) {
		.ways:not(.one) {
			grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		}
	}
</style>
