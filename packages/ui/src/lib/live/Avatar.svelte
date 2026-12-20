<script lang="ts">
	// Someone's initials on their colour.
	import { textOn, type LivePerson } from '@kitcms/core/client';

	let { person, size = 22 }: { person: LivePerson; size?: number } = $props();
	const initials = $derived.by(() => {
		const words = person.name.split('@')[0]!.trim().split(/[\s._-]+/).filter(Boolean);
		const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : [words[0] ?? '?'];
		return letters.map((w) => [...w][0]!.toUpperCase()).join('');
	});
</script>

<span
	class="kc-avatar"
	role="img"
	aria-label={person.name}
	title={person.name}
	style:background={person.color}
	style:color={textOn(person.color)}
	style:width="{size}px"
	style:height="{size}px"
	style:font-size="{Math.round(size * 0.43)}px">{initials}</span
>

<style>
	.kc-avatar {
		display: inline-grid;
		place-items: center;
		flex: none;
		border-radius: 50%;
		font-weight: 600;
		line-height: 1;
		letter-spacing: 0.01em;
		user-select: none;
	}
</style>
