<script lang="ts">
	// One-click deploy. `inverted`: white on an orange field.
	import { DEPLOY_URL } from './starter';

	let { inverted = false }: { inverted?: boolean } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a class="deploy" class:inverted href={DEPLOY_URL} rel="noopener">
	<svg aria-hidden="true" width="38" height="26" viewBox="0 0 38 26">
		<path fill="currentColor" d="M9.5 26a8.5 8.5 0 0 1-.9-16.95A11.5 11.5 0 0 1 30.4 11 7.6 7.6 0 0 1 30 26Z" />
	</svg>
	<span><strong>Deploy to Cloudflare</strong> <span class="how">One click with our template</span></span>
</a>

<style>
	.deploy {
		display: inline-flex;
		align-items: center;
		gap: 1rem;
		padding: 0.875rem 1.875rem 0.9375rem 1.5rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-ink);
		line-height: 1.25;
		text-decoration: none;
		transition: filter 0.15s ease;
	}
	.deploy:hover {
		filter: brightness(1.1);
	}
	.deploy:focus-visible {
		outline: 3px solid var(--accent);
		outline-offset: 3px;
	}
	.inverted {
		background: #fff;
		color: var(--brand-ink);
	}
	.inverted:focus-visible {
		outline-color: var(--brand-ink);
	}
	svg {
		flex: none;
	}
	strong {
		display: block;
		font-size: 1.25rem;
		font-weight: 700;
	}
	.how {
		font-size: 1rem;
		font-weight: 500;
	}
</style>
