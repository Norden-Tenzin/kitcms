<script lang="ts">
	import { formatDate } from '#lib/format.ts';
	import Link from '#lib/Link.svelte';

	let { data } = $props();
	const anchor = (version: string) => `v${version.replaceAll('.', '-')}`;
</script>

<svelte:head>
	<title>What's new | kitcms</title>
	<meta name="description" content="Every kitcms release: what is new, what was fixed, and how to upgrade." />
</svelte:head>

<div class="container wrap">
	<h1>What's new</h1>
	<p class="lead">
		Every release: what is new, what was fixed, and what you need to do.
		<Link href="/docs/deploy/upgrading">How to upgrade</Link>
	</p>
	{#each data.releases as release (release.version)}
		<article id={anchor(release.version)} class:big={release.version.endsWith('.0')}>
			<header>
				<h2><a href="#{anchor(release.version)}">{release.version}</a></h2>
				<p>
					{#if release.date}<time datetime={release.date}>{formatDate(release.date, 'long')}</time>{:else}Coming next{/if}
				</p>
			</header>
			<div class="body">
				<p class="title">{release.title}</p>
				<p class="summary">{release.summary}</p>
				<!-- Safe: rendered at build time from the markdown files in this repository (not user input). -->
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				<div class="notes">{@html release.html.replaceAll('<h2', '<h3').replaceAll('</h2>', '</h3>')}</div>
			</div>
		</article>
	{/each}
</div>

<style>
	.wrap {
		padding-block: clamp(2.25rem, 1.5rem + 3vw, 4.5rem) var(--section);
	}
	h1 {
		margin-bottom: 0.25em;
	}
	.lead {
		max-width: 46rem;
		margin-bottom: clamp(2.5rem, 1.5rem + 4vw, 4.5rem);
		color: var(--fg);
	}
	.lead :global(a) {
		color: var(--accent);
		font-weight: 650;
	}
	article {
		display: grid;
		gap: 1rem 4rem;
		margin-bottom: 1rem;
		padding: clamp(1.375rem, 3vw, 2.75rem);
		border-radius: 0.75rem;
		background: var(--surface);
		scroll-margin-top: calc(var(--header-h) + 1rem);
	}
	h2 {
		margin: 0;
		font-size: clamp(2rem, 1.5rem + 1.6vw, 2.75rem);
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	.big h2 {
		color: var(--accent);
		font-size: clamp(3rem, 2rem + 4vw, 5.5rem);
	}
	h2 a {
		text-decoration: none;
	}
	h2 a:hover {
		text-decoration: underline;
	}
	header p {
		margin: 0.75rem 0 0;
		color: var(--muted);
	}
	.body {
		min-width: 0;
	}
	.title {
		margin: 0 0 0.35rem;
		font-size: clamp(1.4rem, 1.2rem + 0.9vw, 1.875rem);
		font-weight: 700;
		letter-spacing: -0.025em;
		line-height: 1.15;
	}
	.summary {
		max-width: 44rem;
		margin: 0;
		font-size: 1.1875rem;
	}
	.notes {
		max-width: 46rem;
		margin-top: 1.5rem;
	}
	.notes :global(h3) {
		margin: 1.75rem 0 0.5rem;
		font-size: 1.1875rem;
	}
	.notes :global(.anchor) {
		display: none;
	}
	.notes :global(ul) {
		margin: 0;
		padding-left: 1.2em;
	}
	.notes :global(li) {
		margin-bottom: 0.5rem;
	}
	.notes :global(a) {
		color: var(--accent);
	}
	.notes :global(code) {
		padding: 0.12em 0.4em;
		border-radius: 0.3rem;
		background: var(--surface-2);
		font-size: 0.88em;
		overflow-wrap: anywhere;
	}
	@media (min-width: 64rem) {
		article {
			grid-template-columns: 15rem minmax(0, 1fr);
		}
	}
</style>
