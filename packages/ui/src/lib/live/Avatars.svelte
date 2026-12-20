<script lang="ts">
	// A few overlapping avatars, then "+2".
	import type { LivePerson } from '@kitcms/core/client';
	import Avatar from './Avatar.svelte';

	let { people, size = 22, max = 3 }: { people: LivePerson[]; size?: number; max?: number } = $props();
	const more = $derived(people.slice(max));
</script>

{#if people.length > 0}
	<span class="kc-avatars" data-testid="avatars">
		{#each people.slice(0, max) as person (person.id)}<span class="one"><Avatar {person} {size} /></span>{/each}
		{#if more.length > 0}
			<span class="more" title={more.map((p) => p.name).join(', ')}>+{more.length}</span>
		{/if}
	</span>
{/if}

<style>
	.kc-avatars {
		display: inline-flex;
		align-items: center;
		flex: none;
		vertical-align: middle;
	}
	.one {
		display: inline-flex;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--kc-surface);
	}
	.one + .one {
		margin-left: -1px;
	}
	.more {
		margin-left: 4px;
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--kc-muted);
	}
</style>
