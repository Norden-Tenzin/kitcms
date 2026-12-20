<script lang="ts">
	// A working miniature of the admin: the heading is yours, the subheading is being typed by "Tashi"
	// until you take it over, and the page beside it follows. The page is the home page of Halden Studio,
	// the fictional demo site in `apps/playground` (photo: see the credit below the editor).
	import '../site.css';
	import '@fontsource/instrument-serif/latin-400.css';
	import { onMount } from 'svelte';
	import photo from './type-tray.jpg';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'liveDemo'> } = $props();

	const FULL =
		'We are a studio of four in Bengaluru. We make brand identities, websites, products and photographs for small companies that care how their work looks.';
	const PHOTO_SOURCE =
		'https://commons.wikimedia.org/wiki/File:Type_case_with_movable_types_for_letterpress_printing_in_the_Gutenberg_Museum,_Mainz,_Germany_(48988492232).jpg';

	const uid = $props.id();
	let heading = $state('Design for businesses that make things');
	let typed = $state(FULL.length);
	let mine = $state(false);
	let own = $state(FULL);
	const subheading = $derived(mine ? own : FULL.slice(0, typed));

	let editor: HTMLElement | undefined = $state();
	onMount(() => {
		const calm = matchMedia('(prefers-reduced-motion: reduce)');
		let visible = false;
		const seen = new IntersectionObserver(([entry]) => (visible = entry?.isIntersecting ?? false));
		if (editor) seen.observe(editor);
		const timer = setInterval(() => {
			if (mine || !visible || calm.matches) return;
			// Stays on the full text for a while, then types its second half again.
			typed = typed > FULL.length + 45 ? 38 : typed + 1;
		}, 90);
		return () => {
			clearInterval(timer);
			seen.disconnect();
		};
	});

	function toggle() {
		if (!mine) own = FULL.slice(0, typed);
		else typed = FULL.length;
		mine = !mine;
	}
</script>

{#snippet person(initials: string, color: string)}<span class="avatar" style:background={color}>{initials}</span>{/snippet}

<section class="demo">
	<div class="container">
		<div class="editor" bind:this={editor}>
			<div class="side" aria-hidden="true">
				<strong>Halden Studio</strong>
				{#each ['Dashboard', 'Users', 'Pages', 'Posts', 'Media', 'Site settings'] as item (item)}
					<span class:on={item === 'Pages'}>
						{item}
						{#if item === 'Pages'}<span class="people">{@render person('TD', '#0b7285')}{@render person('AK', '#2b7a1f')}</span>{/if}
					</span>
				{/each}
			</div>
			<div class="main">
				<div class="top" aria-hidden="true">
					<strong>Home</strong>
					<span class="people big">{@render person('TD', '#0b7285')}{@render person('AK', '#2b7a1f')}</span>
					<span class="buttons"><span>Save draft</span><span class="publish">Publish</span></span>
				</div>
				<div class="cols">
					<div class="form">
						<div>
							<label for="{uid}-h">Heading</label>
							<input id="{uid}-h" class="field" bind:value={heading} maxlength="80" autocomplete="off" />
						</div>
						<div>
							<label for="{uid}-s">Subheading</label>
							<div class="held" style:--who={mine ? '#3b5bdb' : '#0b7285'}>
								{#if mine}
									<textarea id="{uid}-s" class="field" bind:value={own} maxlength="220"></textarea>
								{:else}
									<textarea id="{uid}-s" class="field" value={subheading} readonly></textarea>
								{/if}
								<span class="tag">{mine ? 'You' : 'Tashi'}</span>
							</div>
							<button type="button" onclick={toggle}>{mine ? 'Give it back to Tashi' : 'Take over from Tashi'}</button>
						</div>
						<div aria-hidden="true">
							<span class="label">Button label</span>
							<div class="held" style:--who="#2b7a1f">
								<div class="field">See our work</div>
								<span class="tag">Asha</span>
							</div>
						</div>
					</div>
					<div class="preview">
						<div class="bar"><strong>Preview</strong> <span>Halden Studio, home page</span></div>
						<div class="pane">
							<div class="page">
								<div class="nav" aria-hidden="true">
									<span class="logo">Halden Studio</span>
									<span class="links"><span>Work</span><span>Services</span><span>About</span><span>Blog</span><span>Contact</span><span class="cta">Start a project</span></span>
								</div>
								<div class="hero">
									<div>
										<p class="title">{heading}</p>
										<p class="text">{subheading}</p>
										<span class="cta" aria-hidden="true">See our work</span>
									</div>
									<img src={photo} width="720" height="900" alt="A wooden type case filled with metal letters" />
								</div>
								<div class="next" aria-hidden="true">
									<p>What we make</p>
									<p class="text">Four kinds of work, each done by the people whose names are on the team page.</p>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
		<div class="below">
			{#if block.caption}<p class="caption">{block.caption}</p>{/if}
			<p class="credit">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				Photo: <a href={PHOTO_SOURCE} rel="noopener">dronepicr</a>, CC BY 2.0, cropped
			</p>
		</div>
	</div>
</section>

<style>
	.demo {
		padding-block: clamp(1rem, 3vw, 2.75rem);
		background: var(--brand);
		color: var(--brand-ink);
		color-scheme: light;
	}
	.below {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 2rem;
		margin-top: 1.25rem;
	}
	.below p {
		margin: 0;
	}
	.caption {
		font-size: 1.1875rem;
		font-weight: 600;
	}
	.credit {
		font-size: 0.9375rem;
	}

	/* The admin keeps its own look (packages/ui theme.css), in its light theme. */
	.editor {
		display: flex;
		overflow: hidden;
		border-radius: 0.75rem;
		background: #f6f7f9;
		color: #14171f;
		font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
		font-size: 0.9375rem;
		line-height: 1.5;
	}
	.side {
		display: none;
		flex: 0 0 13.5rem;
		flex-direction: column;
		gap: 0.25rem;
		padding: 1.125rem 0.75rem;
		border-right: 1px solid #dfe3ea;
		background: #fff;
	}
	.side strong {
		padding: 0 0.625rem 0.75rem;
	}
	.side > span {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.5rem 0.625rem;
		border-radius: 0.5rem;
	}
	.side .on {
		background: #3b5bdb;
		color: #fff;
	}
	.people {
		display: inline-flex;
	}
	.avatar {
		display: inline-grid;
		place-items: center;
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 50%;
		color: #fff;
		font-size: 0.5rem;
		font-weight: 700;
	}
	.big .avatar {
		width: 1.625rem;
		height: 1.625rem;
		font-size: 0.6875rem;
	}
	.main {
		flex: 1;
		min-width: 0;
		padding: 1.25rem clamp(0.875rem, 2vw, 1.75rem) 1.75rem;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
	}
	.top > strong {
		font-size: 1.625rem;
		letter-spacing: -0.02em;
		line-height: 1.2;
	}
	.buttons {
		display: flex;
		gap: 0.5rem;
		margin-left: auto;
		font-weight: 600;
	}
	.buttons span {
		padding: 0.625rem 1rem;
		border: 1px solid #cfd5de;
		border-radius: 0.5rem;
		background: #fff;
	}
	.buttons .publish {
		border-color: #3b5bdb;
		background: #3b5bdb;
		color: #fff;
	}
	.cols {
		display: grid;
		gap: 1.5rem;
	}
	.form {
		display: grid;
		align-content: start;
		gap: 1.375rem;
		min-width: 0;
	}
	label,
	.label {
		display: block;
		margin-bottom: 0.375rem;
		font-weight: 600;
	}
	.field {
		display: block;
		width: 100%;
		min-height: 2.75rem;
		margin: 0;
		padding: 0.5625rem 0.75rem;
		border: 1px solid #cfd5de;
		border-radius: 0.5rem;
		background: #fff;
		color: inherit;
		font: inherit;
		font-size: 1rem;
	}
	textarea.field {
		min-height: 11.5rem;
		resize: none;
	}
	input.field:focus-visible {
		outline: 2px solid #3b5bdb;
		outline-offset: 2px;
	}
	.held {
		position: relative;
	}
	.held .field {
		outline: 2px solid var(--who);
		outline-offset: 2px;
	}
	.tag {
		position: absolute;
		top: -0.8rem;
		right: 0.625rem;
		padding: 0.0625rem 0.5625rem;
		border-radius: 999px;
		background: var(--who);
		color: #fff;
		font-size: 0.75rem;
		font-weight: 600;
	}
	.form button {
		min-height: 2.75rem;
		margin-top: 0.75rem;
		padding: 0 0.875rem;
		border: 1px solid #cfd5de;
		border-radius: 0.5rem;
		background: #fff;
		color: inherit;
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.form button:hover {
		background: #eef0f4;
	}
	.form button:focus-visible {
		outline: 2px solid #3b5bdb;
		outline-offset: 2px;
	}

	.preview {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
		border: 1px solid #dfe3ea;
		border-radius: 0.5rem;
		background: #fff;
	}
	.bar {
		padding: 0.6875rem 0.875rem;
	}
	.bar span {
		margin-left: 0.375rem;
		color: #596275;
		font-size: 0.8125rem;
	}

	/* The site, drawn at its own size and scaled to the pane: 1 unit (--u) is 1px of a 1280px wide page,
	   or of a phone-sized page when the pane is narrow. */
	.pane {
		position: relative;
		flex: 1;
		container-type: inline-size;
	}
	.page {
		--u: calc(100cqw / 430);
		overflow: hidden;
		background: #f6f5f1;
		color: #161716;
		font-family: var(--font-sans);
		font-size: calc(17 * var(--u));
		line-height: 1.6;
	}
	.page p {
		margin: 0;
	}
	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: calc(80 * var(--u));
		padding-inline: calc(32 * var(--u));
	}
	.logo,
	.title,
	.next p:first-child {
		font-family: 'Instrument Serif', Georgia, serif;
	}
	.logo {
		font-size: calc(30.4 * var(--u));
		line-height: 1;
	}
	.links {
		display: none;
		align-items: center;
		gap: calc(24 * var(--u));
		font-weight: 500;
	}
	.cta {
		display: inline-block;
		padding: calc(13 * var(--u)) calc(24 * var(--u));
		background: #2f5d50;
		color: #fff;
		font-weight: 600;
		line-height: 1.2;
	}
	.hero {
		display: grid;
		align-items: end;
		gap: calc(32 * var(--u));
		padding: calc(40 * var(--u)) calc(32 * var(--u)) calc(96 * var(--u));
	}
	.title {
		max-width: 12ch;
		font-size: calc(64 * var(--u));
		line-height: 0.95;
		letter-spacing: -0.025em;
		overflow-wrap: anywhere;
	}
	.page .text {
		max-width: calc(608 * var(--u));
		margin-top: calc(24 * var(--u));
		color: #62635f;
		font-size: calc(24 * var(--u));
		line-height: 1.45;
	}
	.hero .text {
		min-height: 10.2em;
	}
	.hero img {
		display: block;
		width: 100%;
		height: auto;
	}
	.next {
		padding: 0 calc(32 * var(--u)) calc(64 * var(--u));
	}
	.next p:first-child {
		font-size: calc(60 * var(--u));
		line-height: 1;
		letter-spacing: -0.02em;
	}
	@media (min-width: 40rem) {
		.pane {
			aspect-ratio: 16 / 10;
		}
		.page {
			--u: calc(100cqw / 1280);
			position: absolute;
			inset: 0;
		}
		.links {
			display: flex;
		}
		.hero {
			grid-template-columns: 7fr 5fr;
			gap: calc(64 * var(--u));
		}
		.title {
			font-size: calc(111.4 * var(--u));
		}
		.hero .text {
			min-height: 5.8em;
		}
		.next p:first-child {
			font-size: calc(72 * var(--u));
		}
		textarea.field {
			min-height: 7rem;
		}
	}
	@media (min-width: 60rem) {
		.side {
			display: flex;
		}
		.cols {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.67fr);
		}
		.pane {
			min-height: 26rem;
			aspect-ratio: auto;
		}
		textarea.field {
			min-height: 11.5rem;
		}
	}
</style>
