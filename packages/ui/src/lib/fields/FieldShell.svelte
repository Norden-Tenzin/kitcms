<script lang="ts">
	// Label, required mark, description and error for one field. Every field component uses it.
	import type { Snippet } from 'svelte';
	import type { ClientField } from '@kitcms/core/client';
	import { tick } from 'svelte';
	import { getFormContext } from '../form/context';
	import FieldHolder from '../live/FieldHolder.svelte';
	import { fieldId } from './types';

	let {
		field,
		path,
		children,
		/** `fieldset` for groups of inputs (radio-like widgets, containers); `label` wraps nothing. */
		as = 'div',
	}: { field: ClientField; path: string; children: Snippet; as?: 'div' | 'fieldset' } = $props();

	const ctx = getFormContext();
	const id = $derived(fieldId(path));
	const error = $derived(ctx.errors[path]);

	/** Someone else who is in this field right now: it is theirs until they leave it. */
	const holder = $derived(ctx.live?.holder(path));
	let body = $state<HTMLElement>();
	let taking = false;
	$effect(() => {
		if (holder || !taking) return;
		taking = false;
		void tick().then(() => body?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, [contenteditable="true"], button')?.focus());
	});
</script>

{#snippet control()}
	<div class="kc-field__body" class:kc-field__body--held={holder}>
		<div class="kc-field__control" inert={holder !== undefined} bind:this={body}>{@render children()}</div>
		{#if holder && ctx.live}
			<FieldHolder doc={ctx.live} seat={holder} {path} label={field.label} ontake={() => (taking = true)} />
		{/if}
	</div>
{/snippet}

{#if as === 'fieldset'}
	<fieldset class="kc-field" class:kc-field--error={error} data-path={path}>
		<legend class="kc-field__label">
			{field.label}{#if field.required}<span class="kc-field__req" aria-hidden="true">*</span>{/if}
		</legend>
		{@render control()}
		{#if field.admin.description}<p class="kc-field__desc" id="{id}-desc">{field.admin.description}</p>{/if}
		{#if error}<p class="kc-field__error" id="{id}-err" role="alert">{error}</p>{/if}
	</fieldset>
{:else}
	<div class="kc-field" class:kc-field--error={error} data-path={path}>
		<label class="kc-field__label" for={id}>
			{field.label}{#if field.required}<span class="kc-field__req" aria-hidden="true">*</span>{/if}
		</label>
		{@render control()}
		{#if field.admin.description}<p class="kc-field__desc" id="{id}-desc">{field.admin.description}</p>{/if}
		{#if error}<p class="kc-field__error" id="{id}-err" role="alert">{error}</p>{/if}
	</div>
{/if}

<style>
	.kc-field {
		display: grid;
		gap: 0.375rem;
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
	}
	.kc-field__body {
		position: relative;
		min-width: 0;
	}
	.kc-field__control {
		display: grid;
		gap: 0.375rem;
		min-width: 0;
	}
	.kc-field__label {
		font-weight: 500;
		font-size: 0.875rem;
		color: var(--kc-text);
		padding: 0;
	}
	.kc-field__req {
		color: var(--kc-danger);
		margin-left: 0.125rem;
	}
	.kc-field__desc {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--kc-muted);
	}
	.kc-field__error {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--kc-danger);
	}
</style>
