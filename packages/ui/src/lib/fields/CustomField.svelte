<script lang="ts">
	// A field edited by the site's own component (the field's `admin.component`, registered under `fields` in
	// `kitcms.admin.ts`). This wrapper does what every field must (see ./types.ts): the label, description and
	// error (FieldShell), and the form input that submits the value: JSON for json fields (the server parses it),
	// the plain value otherwise. Read-only: no input, so the stored value is kept. The component only edits.
	import type { ClientField } from '@kitcms/core/client';
	import { getFormContext } from '../form/context';
	import FieldShell from './FieldShell.svelte';
	import { fieldId } from './types';

	let { field, path, value = $bindable() }: { field: ClientField; path: string; value: unknown } = $props();

	const ctx = getFormContext();
	const id = $derived(fieldId(path));
	const readOnly = $derived(Boolean(field.admin.readOnly) || ctx.readOnly);
	const componentName = $derived(field.admin.component ?? '');
	const loader = $derived(ctx.customFields?.[componentName]);
	const submitted = $derived(
		field.type === 'json' ? (value === null || value === undefined ? '' : JSON.stringify(value)) : value === null || value === undefined ? '' : String(value),
	);
</script>

<FieldShell {field} {path}>
	{#if !readOnly}<input type="hidden" name={path} value={submitted} />{/if}
	{#if loader}
		{#await loader()}
			<p class="kc-custom__loading">Loading…</p>
		{:then loaded}
			<loaded.default {field} {path} {id} {readOnly} bind:value />
		{:catch}
			<p class="kc-custom__missing" role="alert">The editor for this field couldn’t be loaded. Reload the page to try again.</p>
		{/await}
	{:else}
		<p class="kc-custom__missing">No component "{componentName}" is registered under `fields` in kitcms.admin.ts.</p>
	{/if}
</FieldShell>

<style>
	.kc-custom__loading {
		margin: 0;
		color: var(--kc-muted);
	}
	.kc-custom__missing {
		margin: 0;
		color: var(--kc-danger);
	}
</style>
