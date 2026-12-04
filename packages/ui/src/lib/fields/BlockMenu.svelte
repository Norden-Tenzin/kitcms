<script lang="ts">
	// A dropdown of block types under its button ("Add block", "Insert after"). Built on the popover API: the
	// menu sits in the top layer, so no card clips it and nothing below it moves; the browser closes it on
	// Escape and on a click outside. Arrow keys move between the items.
	import Icon, { type IconName } from '../Icon.svelte';

	let {
		label,
		ariaLabel,
		icon,
		primary = false,
		disabled = false,
		blocks,
		onpick,
	}: {
		label: string;
		ariaLabel?: string;
		icon?: IconName;
		/** The solid button style ("Add block") rather than the quiet one used in row toolbars. */
		primary?: boolean;
		disabled?: boolean;
		blocks: { slug: string; label: string }[];
		onpick: (slug: string) => void;
	} = $props();

	const menuId = $props.id();
	let trigger = $state<HTMLButtonElement>();
	let menu = $state<HTMLDivElement>();
	let open = $state(false);

	const items = () => [...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];

	/** Under the button, kept inside the window (above the button when there is no room below). */
	function place() {
		if (!trigger || !menu) return;
		const button = trigger.getBoundingClientRect();
		const gap = 4;
		const margin = 8;
		const left = Math.max(
			margin,
			Math.min(button.left, window.innerWidth - menu.offsetWidth - margin),
		);
		const below = button.bottom + gap;
		const top =
			below + menu.offsetHeight > window.innerHeight - margin
				? Math.max(margin, button.top - gap - menu.offsetHeight)
				: below;
		menu.style.left = `${left}px`;
		menu.style.top = `${top}px`;
	}

	function toggled(event: ToggleEvent) {
		open = event.newState === 'open';
		if (!open) return;
		place();
		items()[0]?.focus();
	}

	function close() {
		if (open) menu?.hidePopover();
	}

	function pick(slug: string) {
		menu?.hidePopover();
		trigger?.focus();
		onpick(slug);
	}

	function moveFocus(event: KeyboardEvent) {
		const buttons = items();
		const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
		const next =
			event.key === 'ArrowDown'
				? (current + 1) % buttons.length
				: event.key === 'ArrowUp'
					? (current - 1 + buttons.length) % buttons.length
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? buttons.length - 1
							: -1;
		if (next < 0) return;
		event.preventDefault();
		buttons[next]?.focus();
	}
</script>

<!-- A page scroll or resize would leave the menu behind its button: close it instead. -->
<svelte:window onscroll={close} onresize={close} />

<button
	type="button"
	class="kc-btn"
	class:kc-btn--ghost={!primary}
	bind:this={trigger}
	{disabled}
	popovertarget={menuId}
	aria-haspopup="menu"
	aria-expanded={open}
	aria-label={ariaLabel}
>
	{#if icon}<Icon name={icon} />{/if}
	<span>{label}</span>
	<Icon name="chevron-down" size={14} />
</button>
<div
	id={menuId}
	popover="auto"
	class="kc-card kc-block-menu"
	role="menu"
	tabindex="-1"
	aria-label="Choose a block"
	bind:this={menu}
	ontoggle={toggled}
	onkeydown={moveFocus}
>
	{#each blocks as block (block.slug)}
		<button
			type="button"
			role="menuitem"
			class="kc-btn kc-btn--ghost"
			tabindex="-1"
			onclick={() => pick(block.slug)}
		>
			<span>{block.label}</span>
			<span class="kc-muted kc-block-menu__slug">{block.slug}</span>
		</button>
	{/each}
</div>

<style>
	.kc-block-menu {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 0.25rem;
		min-width: 14rem;
		max-height: min(24rem, calc(100dvh - 1rem));
		overflow-y: auto;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.15);
	}
	.kc-block-menu:popover-open {
		display: grid;
		gap: 0.125rem;
	}
	.kc-block-menu button {
		width: 100%;
		justify-content: space-between;
		display: flex;
		gap: 1rem;
	}
	.kc-block-menu__slug {
		font-size: 0.75rem;
	}
</style>
