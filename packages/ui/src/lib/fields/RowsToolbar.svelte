<script lang="ts">
	// The line above an array/blocks field's rows: how many there are (and the limits), and one button that
	// expands or collapses every row at once.
	import Icon from '../Icon.svelte';

	let {
		count,
		noun,
		minRows,
		maxRows,
		allCollapsed,
		onsetall,
	}: {
		count: number;
		/** Singular and plural, e.g. ['block', 'blocks']. */
		noun: [string, string];
		minRows?: number;
		maxRows?: number;
		allCollapsed: boolean;
		/** `true`: collapse every row; `false`: expand every row. */
		onsetall: (collapsed: boolean) => void;
	} = $props();
</script>

{#if count > 0 || minRows !== undefined || maxRows !== undefined}
	<div class="kc-rows-toolbar">
		<p class="kc-muted kc-rows-toolbar__count">
			{count}
			{count === 1 ? noun[0] : noun[1]}{#if minRows !== undefined}, min {minRows}{/if}{#if maxRows !== undefined},
				max {maxRows}{/if}
		</p>
		{#if count > 1}
			<button
				type="button"
				class="kc-btn kc-btn--ghost kc-rows-toolbar__all"
				data-testid="rows-toggle-all"
				onclick={() => onsetall(!allCollapsed)}
			>
				<Icon name={allCollapsed ? 'chevrons-up-down' : 'chevrons-down-up'} />
				{allCollapsed ? 'Expand all' : 'Collapse all'}
			</button>
		{/if}
	</div>
{/if}

<style>
	.kc-rows-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 2rem;
	}
	.kc-rows-toolbar__count {
		margin: 0;
		font-size: 0.8125rem;
	}
	.kc-rows-toolbar__all {
		font-size: 0.8125rem;
	}
</style>
