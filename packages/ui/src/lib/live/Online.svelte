<script lang="ts">
	// The "3 online" button in the top bar, on every page: who has the admin open, and where they are.
	// Hidden while you are the only one.
	import type { LiveSeat } from '@kitcms/core/client';
	import { collectionHref, refHref } from '../links';
	import Avatar from './Avatar.svelte';
	import Avatars from './Avatars.svelte';
	import type { Live } from './live.svelte';

	let { live, sections }: { live: Live; /** Menu names by collection slug (globals: `_global_<slug>`). */ sections: Record<string, string> } = $props();

	let button = $state<HTMLButtonElement>();
	let panel = $state<HTMLDivElement>();
	let open = $state(false);

	function toggled(event: ToggleEvent) {
		open = event.newState === 'open';
		if (!open || !button || !panel) return;
		const at = button.getBoundingClientRect();
		panel.style.top = `${at.bottom + 4}px`;
		panel.style.right = `${Math.max(8, document.documentElement.clientWidth - at.right)}px`;
	}

	interface Where {
		key: string;
		text: string;
		href: string;
	}
	/** The pages they are on, once each. */
	function pages(seats: LiveSeat[]): Where[] {
		const out: Record<string, Where> = {};
		for (const { at } of seats) {
			if (!at) continue;
			const isGlobal = at.section.startsWith('_global_');
			const name = sections[at.section] ?? at.section.replace('_global_', '');
			const key = `${at.section}/${at.id ?? ''}`;
			out[key] = {
				key,
				text: at.title && !isGlobal ? `${name} / ${at.title}` : name,
				href: isGlobal || at.id ? refHref(at.section, at.id ?? '') : collectionHref(at.section),
			};
		}
		return Object.values(out);
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href comes from ../links, which calls resolve() -->

{#if live.others.length > 0}
	<button
		type="button"
		class="kc-btn online"
		popovertarget="kc-online"
		aria-expanded={open}
		data-testid="online"
		bind:this={button}
	>
		<Avatars people={live.others.map((o) => o.person)} size={20} />
		{live.others.length + 1} online
	</button>
	<div id="kc-online" popover="auto" class="kc-card list" role="dialog" aria-label="Who is online" bind:this={panel} ontoggle={toggled}>
		<ul>
			{#each live.others as { person, seats } (person.id)}
				<li>
					<Avatar {person} size={28} />
					<div class="who">
						<strong>{person.name}</strong>
						{#each pages(seats) as page (page.key)}
							<a href={page.href} onclick={() => panel?.hidePopover()}>{page.text}</a>
						{:else}
							<span class="kc-muted">Online</span>
						{/each}
					</div>
				</li>
			{/each}
			{#if live.me}
				<li>
					<Avatar person={live.me} size={28} />
					<div class="who"><strong>You</strong></div>
				</li>
			{/if}
		</ul>
	</div>
{/if}

<style>
	.online {
		margin-left: auto;
		border-radius: 999px;
		padding: 0.2rem 0.75rem 0.2rem 0.4rem;
		min-height: 2rem;
		font-size: 0.8125rem;
		white-space: nowrap;
	}
	.list {
		position: fixed;
		inset: auto;
		top: 3.25rem;
		right: 0.75rem;
		margin: 0;
		padding: 0.5rem;
		width: min(19rem, calc(100vw - 1rem));
		max-height: 70vh;
		overflow-y: auto;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.15);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.4rem;
	}
	.who {
		display: grid;
		min-width: 0;
		font-size: 0.8125rem;
	}
	.who strong {
		font-size: 0.875rem;
		font-weight: 500;
	}
	.who a,
	.who strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@media (max-width: 800px), (pointer: coarse) {
		.online {
			min-height: 2.75rem;
		}
	}
</style>
