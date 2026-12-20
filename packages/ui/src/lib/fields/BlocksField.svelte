<script lang="ts">
	// Blocks: an ordered list of rows, each one of the block types the config allows. Like
	// ArrayField, rows render in array order with their CURRENT index in every input name.
	import { tick } from 'svelte';
	import type { FieldOf } from '@kitcms/core/client';
	import { FORM } from '@kitcms/core/client';
	import { getFormContext } from '../form/context';
	import BlockMenu from './BlockMenu.svelte';
	import FieldShell from './FieldShell.svelte';
	import RenderFields from './RenderFields.svelte';
	import RowCard from './RowCard.svelte';
	import RowsToolbar from './RowsToolbar.svelte';
	import { RowDrag } from './rowDrag.svelte';
	import { cloneRow, emptyRow, moveItem, rowSummary, type Row } from './rows';
	import type { FieldProps } from './types';

	let { field, path, value = $bindable() }: FieldProps<FieldOf<'blocks', 'client'>> = $props();

	const ctx = getFormContext();
	const readOnly = $derived(Boolean(field.admin.readOnly) || ctx.readOnly);

	if (!Array.isArray(value)) value = [];
	const rows = $derived(value as Row[]);

	const blockBySlug = $derived(new Map(field.blocks.map((b) => [b.slug, b])));
	const menuBlocks = $derived(
		field.blocks.map((block) => ({ slug: block.slug, label: block.labels.singular })),
	);
	const full = $derived(field.maxRows !== undefined && rows.length >= field.maxRows);
	const atMin = $derived(field.minRows !== undefined && rows.length <= field.minRows);

	let collapsed = $state<Record<string, boolean>>({});
	let root: HTMLElement | undefined = $state();

	const rowKey = (row: Row, i: number) => (typeof row.id === 'string' && row.id ? row.id : `#${i}`);
	const hasError = (i: number) =>
		Object.keys(ctx.errors).some((k) => k.startsWith(`${path}.${i}.`));
	const allCollapsed = $derived(
		rows.length > 0 && rows.every((row, index) => collapsed[rowKey(row, index)] === true),
	);

	function setAllCollapsed(state: boolean) {
		collapsed = Object.fromEntries(rows.map((row, index) => [rowKey(row, index), state]));
	}

	async function focusRow(id: string) {
		await tick();
		root?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"] [data-row-focus]`)?.focus();
	}

	function insert(slug: string, at: number) {
		const block = blockBySlug.get(slug);
		if (!block || full || readOnly) return;
		const row = emptyRow(block.fields, { blockType: slug });
		value = [...rows.slice(0, at), row, ...rows.slice(at)];
		void focusRow(row.id as string);
	}
	function move(from: number, to: number) {
		value = moveItem(rows, from, to);
	}
	function duplicate(i: number) {
		if (full) return;
		const copy = cloneRow($state.snapshot(rows[i]!) as Row);
		value = [...rows.slice(0, i + 1), copy, ...rows.slice(i + 1)];
		void focusRow(copy.id as string);
	}
	async function remove(i: number) {
		if (atMin) return;
		value = rows.filter((_, j) => j !== i);
		await tick();
		root?.querySelector<HTMLElement>('.kc-block-add button')?.focus();
	}

	const drag = new RowDrag(move);
</script>

<FieldShell {field} {path} as="fieldset">
	<div class="kc-rows" bind:this={root}>
		<input type="hidden" name={FORM.marker(path)} value="1" disabled={readOnly} />
		<RowsToolbar
			count={rows.length}
			noun={['block', 'blocks']}
			minRows={field.minRows}
			maxRows={field.maxRows}
			{allCollapsed}
			onsetall={setAllCollapsed}
		/>
		{#each rows as row, i (rowKey(row, i))}
			{@const rowPath = `${path}.${i}`}
			{@const slug = typeof row.blockType === 'string' ? row.blockType : ''}
			{@const block = blockBySlug.get(slug)}
			<RowCard
				index={i}
				rowId={rowKey(row, i)}
				title={block ? block.labels.singular : `Unknown block "${slug}"`}
				subtitle={block ? rowSummary(block.fields, row) : ''}
				collapsed={collapsed[rowKey(row, i)] === true}
				hasError={hasError(i)}
				{readOnly}
				count={rows.length}
				canDuplicate={!full && block !== undefined}
				people={ctx.live?.within(`${path}.${i}`)}
				dragging={drag.from === i}
				dropTarget={drag.over === i && drag.from !== i}
				ontoggle={() => (collapsed[rowKey(row, i)] = !collapsed[rowKey(row, i)])}
				onmove={(d) => move(i, i + d)}
				onduplicate={() => duplicate(i)}
				onremove={() => remove(i)}
				ondragstart={(e) => drag.start(i, e)}
				ondragend={drag.end}
				ondragover={(e) => drag.dragover(i, e)}
				ondrop={(e) => drag.drop(i, e)}
			>
				{#snippet actions()}
					{#if !full}
						<BlockMenu
							label="Insert after"
							ariaLabel="Insert a block after row {i + 1}"
							icon="plus"
							blocks={menuBlocks}
							onpick={(picked) => insert(picked, i + 1)}
						/>
					{/if}
				{/snippet}
				<input type="hidden" name="{rowPath}.id" value={typeof row.id === 'string' ? row.id : ''} />
				<input type="hidden" name="{rowPath}.blockType" value={slug} />
				{#if block}
					<RenderFields
						fields={block.fields}
						layout={block.layout}
						bind:values={() => rows[i]!, (v) => (rows[i] = v)}
						prefix={rowPath}
					/>
				{:else}
					<p class="kc-alert" role="alert">
						This block type ("{slug}") is no longer in the config. Its content can't be edited here
						and is dropped when you save, unless you remove the row first or restore the block.
					</p>
				{/if}
			</RowCard>
		{/each}
		{#if !readOnly}
			<div class="kc-block-add">
				<BlockMenu
					label="Add block"
					icon="plus"
					primary
					disabled={full}
					blocks={menuBlocks}
					onpick={(picked) => insert(picked, rows.length)}
				/>
			</div>
		{/if}
	</div>
</FieldShell>

<style>
	.kc-rows {
		display: grid;
		gap: 0.75rem;
		min-width: 0;
	}
	.kc-block-add {
		display: flex;
		justify-content: flex-start;
	}
</style>
