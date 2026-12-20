<script lang="ts">
	import '../site.css';
	import { highlight } from '../highlight';
	import Img from '../Img.svelte';
	import { asMedia } from '../media';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'codeShowcase'> } = $props();
	const image = $derived(asMedia(block.image));
	const language = $derived(block.language ?? 'ts');
	// Safe for {@html}: `highlight` escapes every character of the (CMS) input.
	const html = $derived(highlight(block.code, language));

	const humanize = (key: string) =>
		key
			.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
			.replace(/^./, (c) => c.toUpperCase());

	// Without a screenshot: the admin's edit form, drawn from the snippet's own fields (`name: f.type(`).
	type Field = { label: string; type: string };
	const fields = $derived.by((): Field[] => {
		const found: Field[] = [];
		for (const m of (block.code ?? '').matchAll(/^\s*(\w+):\s*f\.(\w+)\(/gm)) {
			found.push({ label: humanize(m[1]!), type: m[2]! });
		}
		return found.slice(0, 5);
	});
	const sample = (f: Field) =>
		({
			text: 'Monsoon opening hours',
			slug: 'monsoon-opening-hours',
			date: '21 December 2026',
			richText: 'From June to September we open at ten and close at six.',
			textarea: 'From June to September we open at ten and close at six.',
		})[f.type] ?? '';
</script>

<section class="section showcase">
	<div class="container">
		<header>
			{#if block.title}<h2>{block.title}</h2>{/if}
			{#if block.text}<p class="lead">{block.text}</p>{/if}
		</header>
		<div class="pair">
			<figure class="code">
				{#if block.filename}<figcaption class="filename">{block.filename}</figcaption>{/if}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				<pre tabindex="0"><code class="language-{language}">{@html html}</code></pre>
			</figure>
			<figure class="shot">
				{#if image}
					<Img media={image} widths={[640, 1000, 1400]} sizes="(min-width: 64rem) 40vw, 100vw" />
				{:else}
					<div class="form" role="img" aria-label={block.caption || 'The edit form in the admin'}>
						<div class="sheet" aria-hidden="true">
							<strong class="new">New post</strong>
							{#each fields as f (f.label)}
								<div>
									<span class="flabel">{f.label}</span>
									<span class="finput" class:tall={f.type === 'richText' || f.type === 'textarea'}>{sample(f)}</span>
								</div>
							{/each}
						</div>
					</div>
				{/if}
				{#if image && block.caption}<figcaption>{block.caption}</figcaption>{/if}
			</figure>
		</div>
	</div>
</section>

<style>
	.showcase {
		background: var(--surface);
	}
	header {
		margin-bottom: clamp(1.75rem, 1rem + 2vw, 2.75rem);
	}
	header :global(.lead) {
		max-width: 36rem;
		color: var(--fg);
	}
	.pair {
		display: grid;
		gap: 1rem;
	}
	figure {
		margin: 0;
		min-width: 0;
	}
	.code {
		display: flex;
		flex-direction: column;
	}
	.code pre {
		flex: 1;
	}
	.filename {
		padding: 0.75rem 1.25rem;
		border-radius: 0.75rem 0.75rem 0 0;
		background: var(--surface-2);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	pre {
		margin: 0;
		overflow-x: auto;
		padding: clamp(1.25rem, 2vw, 1.75rem);
		border-radius: 0 0 0.75rem 0.75rem;
		background: var(--code-bg);
		color: var(--tok-punct);
		font-size: clamp(0.875rem, 0.8rem + 0.25vw, 1rem);
		line-height: 1.7;
		tab-size: 2;
	}
	.code :global(pre:only-child) {
		border-radius: 0.75rem;
	}
	.shot :global(img) {
		width: 100%;
		height: auto;
		border-radius: 0.75rem;
	}
	figcaption:not(.filename) {
		margin-top: 0.75rem;
		font-size: 0.9375rem;
		color: var(--muted);
	}

	/* ---- The admin's form (its own look, light theme), on a field of the brand orange ---- */
	.form {
		height: 100%;
		padding: clamp(1rem, 2.4vw, 2.25rem);
		border-radius: 0.75rem;
		background: var(--brand);
	}
	.sheet {
		display: grid;
		gap: 1rem;
		padding: 1.5rem;
		border-radius: 0.5rem;
		background: #fff;
		color: #14171f;
		font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
		font-size: 0.9375rem;
		line-height: 1.5;
	}
	.new {
		font-size: 1.5rem;
		line-height: 1.2;
	}
	.flabel {
		display: block;
		margin-bottom: 0.3rem;
		font-weight: 600;
	}
	.finput {
		display: block;
		min-height: 2.75rem;
		padding: 0.5625rem 0.75rem;
		border: 1px solid #cfd5de;
		border-radius: 0.5rem;
		font-size: 1rem;
	}
	.finput.tall {
		min-height: 7.5rem;
	}
	@media (min-width: 64rem) {
		.pair {
			grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		}
	}
</style>
