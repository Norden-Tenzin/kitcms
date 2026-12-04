<script lang="ts">
	// The preview pane: a toolbar (desktop/mobile, full screen) and a stage with the previewed site in an
	// iframe. The iframe is what makes the site's own `@media` queries see a real viewport: 1280px wide for
	// desktop, 390px for mobile. The frame is then scaled down to fit the stage, never up.
	//
	// The preview is still rendered by this page (the snippet below), so it keeps reading the live form state
	// with no messaging: the rendered content element is moved into the iframe's (same-origin, empty) document,
	// and the page's stylesheets are mirrored into it as they come and go (preview components load lazily, and
	// Vite swaps styles on hot reload). Preview components must treat `doc`/`block` as READ-ONLY: they are the
	// live form state. Clicks inside the preview don't reach Svelte's delegated handlers (they stay in the
	// iframe's document); previews are for looking at.
	import type { Snippet } from 'svelte';
	import Icon from '../Icon.svelte';

	let { children }: { children: Snippet } = $props();

	const VIEWPORT_WIDTHS = { desktop: 1280, mobile: 390 } as const;
	type Viewport = keyof typeof VIEWPORT_WIDTHS;
	/** On a phone-sized admin window the preview opens in mobile view (a 1280px page would be unreadably small). */
	const PHONE_WINDOW = 640;
	const FRAME_DOCUMENT =
		'<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';

	let chosenViewport = $state<Viewport | undefined>();
	let fullscreen = $state(false);
	let stageWidth = $state(0);
	let stageHeight = $state(0);
	let windowWidth = $state(0);

	const viewport = $derived<Viewport>(
		chosenViewport ?? (windowWidth && windowWidth < PHONE_WINDOW ? 'mobile' : 'desktop'),
	);
	const viewportWidth = $derived(VIEWPORT_WIDTHS[viewport]);
	const scale = $derived(stageWidth ? Math.min(1, stageWidth / viewportWidth) : 1);

	let frame = $state<HTMLIFrameElement>();
	let content = $state<HTMLDivElement>();
	// Typed from the iframe, and appendChild below rather than append: in this package `Document` and
	// `Element.append` are also Cloudflare's HTMLRewriter types.
	let frameDocument = $state<NonNullable<HTMLIFrameElement['contentDocument']>>();

	function frameLoaded() {
		frameDocument = frame?.contentDocument ?? undefined;
	}

	// Moves the rendered preview into the iframe and keeps the iframe's stylesheets in step with the page's.
	$effect(() => {
		const target = frameDocument;
		const previewContent = content;
		if (!target || !previewContent) return;

		const base = target.createElement('style');
		base.textContent =
			'html{color-scheme:light}html,body{margin:0;min-height:100%;background:Canvas;color:CanvasText}';
		target.head.appendChild(base);
		target.body.appendChild(previewContent);

		// Plain bookkeeping inside one effect run, never read by the template: no reactivity wanted.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const copies = new Map<Element, HTMLElement>();
		const syncStyles = () => {
			const sources = new Set(document.head.querySelectorAll('style, link[rel="stylesheet"]'));
			for (const [source, copy] of copies) {
				if (!sources.has(source)) {
					copy.remove();
					copies.delete(source);
				}
			}
			for (const source of sources) {
				const copy = copies.get(source);
				if (!copy) {
					const newCopy = source.cloneNode(true) as HTMLElement;
					// SvelteKit writes stylesheet links relative to the page first loaded. After client-side
					// navigation both the iframe and `link.href` would resolve them against the new URL; the
					// loaded sheet keeps the URL it actually came from.
					if (source instanceof HTMLLinkElement)
						newCopy.setAttribute('href', source.sheet?.href ?? source.href);
					copies.set(source, newCopy);
					target.head.insertBefore(newCopy, base);
				} else if (source instanceof HTMLStyleElement && copy.textContent !== source.textContent) {
					copy.textContent = source.textContent;
				}
			}
		};
		syncStyles();
		let scheduled = false;
		const observer = new MutationObserver(() => {
			if (scheduled) return;
			scheduled = true;
			queueMicrotask(() => {
				scheduled = false;
				syncStyles();
			});
		});
		observer.observe(document.head, { childList: true, subtree: true, characterData: true });
		return () => observer.disconnect();
	});

	function closeOnEscape(event: KeyboardEvent) {
		if (fullscreen && event.key === 'Escape') fullscreen = false;
	}
</script>

<svelte:window onkeydown={closeOnEscape} bind:innerWidth={windowWidth} />

<aside class="pane" class:fullscreen aria-label="Live preview" data-testid="preview-pane">
	<div class="bar">
		<strong>Preview</strong>
		<span class="size" data-testid="preview-size"
			>{viewportWidth}px{scale < 1 ? ` · ${Math.round(scale * 100)}%` : ''}</span
		>
		<span class="spacer"></span>
		<div class="seg" role="group" aria-label="Preview width">
			<button
				type="button"
				class="kc-btn kc-btn--ghost kc-btn--icon"
				aria-pressed={viewport === 'desktop'}
				aria-label="Desktop"
				title="Desktop (1280px)"
				data-testid="preview-desktop"
				onclick={() => (chosenViewport = 'desktop')}><Icon name="monitor" /></button
			>
			<button
				type="button"
				class="kc-btn kc-btn--ghost kc-btn--icon"
				aria-pressed={viewport === 'mobile'}
				aria-label="Mobile"
				title="Mobile (390px)"
				data-testid="preview-mobile"
				onclick={() => (chosenViewport = 'mobile')}><Icon name="smartphone" /></button
			>
		</div>
		<button
			type="button"
			class="kc-btn kc-btn--ghost kc-btn--icon"
			aria-pressed={fullscreen}
			aria-label="Full screen"
			title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
			data-testid="preview-fullscreen"
			onclick={() => (fullscreen = !fullscreen)}
			><Icon name={fullscreen ? 'minimize' : 'maximize'} /></button
		>
	</div>
	<div class="stage" bind:clientWidth={stageWidth} bind:clientHeight={stageHeight}>
		<div
			class="device"
			data-viewport={viewport}
			style:width="{viewportWidth * scale}px"
			style:height="{stageHeight}px"
		>
			<iframe
				bind:this={frame}
				onload={frameLoaded}
				srcdoc={FRAME_DOCUMENT}
				title="Live preview"
				data-testid="preview-frame"
				style:width="{viewportWidth}px"
				style:height="{stageHeight / scale}px"
				style:transform="scale({scale})"
			></iframe>
		</div>
	</div>
	<!-- Rendered here, then moved into the iframe once its document exists. -->
	<div class="holder" hidden>
		<div class="kitcms-preview" bind:this={content}>{@render children()}</div>
	</div>
</aside>

<style>
	.pane {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		border: 1px solid var(--kc-border);
		border-radius: var(--kc-radius);
		background: var(--kc-surface);
		overflow: hidden;
		height: 100%;
		min-height: 20rem;
	}
	.pane.fullscreen {
		position: fixed;
		inset: 0;
		z-index: 1000;
		height: auto;
		border: 0;
		border-radius: 0;
	}
	.bar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.4rem 0.75rem;
		border-bottom: 1px solid var(--kc-border);
	}
	.size {
		color: var(--kc-muted);
		font-size: 0.85em;
		font-variant-numeric: tabular-nums;
	}
	.spacer {
		flex: 1;
	}
	.seg {
		display: inline-flex;
		gap: 0.25rem;
	}
	.bar button[aria-pressed='true'] {
		background: var(--kc-accent);
		color: var(--kc-accent-text);
	}
	.stage {
		overflow: hidden;
		background: var(--kc-bg);
	}
	.device {
		margin: 0 auto;
		overflow: hidden;
		background: Canvas;
	}
	.device[data-viewport='mobile'] {
		box-shadow: 0 0 0 1px var(--kc-border);
	}
	iframe {
		display: block;
		border: 0;
		transform-origin: 0 0;
		background: Canvas;
	}
	/* The previewed site's own base: admin typography and colours don't carry over. */
	.kitcms-preview {
		all: initial;
		display: block;
		background: Canvas;
		color: CanvasText;
		font-family: system-ui, sans-serif;
		line-height: 1.5;
		min-height: 100vh;
		container-type: inline-size;
	}
</style>
