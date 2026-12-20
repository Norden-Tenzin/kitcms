<script lang="ts">
	import '../site.css';
	import type { BlockOf } from './types';

	let { block }: { block: BlockOf<'presence'> } = $props();

	// An example of the admin's page list, with people on the pages.
	const rows = [
		{ page: 'Home', status: 'Draft', people: [['TD', '#0b7285'], ['AK', '#2b7a1f']], who: 'Tashi and Asha are here' },
		{ page: 'Services', status: 'Published', people: [['MR', '#8a2a6b']], who: 'Meera is here' },
		{ page: 'Contact', status: 'Published', people: [], who: 'Nobody' },
	];
</script>

<section class="section">
	<div class="container layout">
		<div>
			<h2>{block.title ?? ''}</h2>
			{#if block.text}<p class="lead">{block.text}</p>{/if}
		</div>
		<div class="field">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="scroll" tabindex="0" role="region" aria-label="Example: who is editing which page">
				<table>
					<thead><tr><th scope="col">Page</th><th scope="col">Status</th><th scope="col">Editing now</th></tr></thead>
					<tbody>
						{#each rows as row (row.page)}
							<tr>
								<th scope="row">{row.page}</th>
								<td>{row.status}</td>
								<td>
									<span class="who">
										{#each row.people as [initials, color] (initials)}<span class="avatar" aria-hidden="true" style:background={color}>{initials}</span>{/each}
										{row.who}
									</span>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	</div>
</section>

<style>
	.layout {
		display: grid;
		align-items: center;
		gap: 2.5rem 4.5rem;
	}
	.lead {
		max-width: 32rem;
		margin: 0;
		color: var(--fg);
	}
	.field {
		min-width: 0;
		padding: clamp(0.75rem, 2.4vw, 2.25rem);
		border-radius: 0.75rem;
		background: var(--surface);
	}
	.scroll {
		overflow-x: auto;
		border-radius: 0.5rem;
	}
	table {
		width: 100%;
		min-width: 25rem;
		border-collapse: collapse;
		background: light-dark(#fff, #17171b);
		font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
		font-size: 1rem;
		line-height: 1.5;
		text-align: left;
	}
	th,
	td {
		padding: 1.0625rem 1.25rem;
	}
	th {
		font-weight: 600;
	}
	tbody tr {
		border-top: 1px solid var(--line);
	}
	.who {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.avatar {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 50%;
		color: #fff;
		font-size: 0.625rem;
		font-weight: 700;
	}
	@media (max-width: 30rem) {
		table {
			min-width: 0;
		}
		tr > :nth-child(2) {
			display: none;
		}
		th,
		td {
			padding-inline: 0.75rem;
		}
	}
	@media (min-width: 64rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		}
	}
</style>
