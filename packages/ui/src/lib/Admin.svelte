<script lang="ts">
	// The admin root. Defines the theme scope (`.kitcms-admin`) and switches on the route view.
	import './theme.css';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import Icon from './Icon.svelte';
	import type { AdminActionData, AdminData, AdminDataOf } from '@kitcms/core/client';
	import { adminHref, collectionHref, globalHref, panelHref } from './links';
	import Login from './views/Login.svelte';
	import FirstUser from './views/FirstUser.svelte';
	import ForgotPassword from './views/ForgotPassword.svelte';
	import ResetPassword from './views/ResetPassword.svelte';
	import Dashboard from './views/Dashboard.svelte';
	import List from './views/List.svelte';
	import type { AdminClientConfig } from './preview/types';
	import Edit from './views/Edit.svelte';
	import Versions from './views/Versions.svelte';
	import Panel from './views/Panel.svelte';
	import Avatars from './live/Avatars.svelte';
	import ColorPicker from './live/ColorPicker.svelte';
	import Online from './live/Online.svelte';
	import { Live, livePath, peopleAt, setLive } from './live/live.svelte';

	let {
		data,
		form,
		admin,
	}: { data: AdminData; form?: AdminActionData | null; admin?: AdminClientConfig } = $props();

	type PublicView = 'login' | 'create-first-user' | 'forgot-password' | 'reset-password';
	type Signed = Exclude<AdminData, { route: { view: PublicView } }>;
	// TypeScript doesn't narrow `data` from `data.route.view`, so views get a typed accessor.
	const as = <V extends AdminData['route']['view']>(v: V) =>
		data.route.view === v ? (data as AdminDataOf<V>) : null;
	const dashboard = $derived(as('dashboard'));
	const list = $derived(as('list'));
	const editing = $derived(as('create') ?? as('edit') ?? as('global'));
	const versions = $derived(as('versions'));
	const panel = $derived(as('panel'));
	const signed = $derived(
		data.route.view === 'login' ||
			data.route.view === 'create-first-user' ||
			data.route.view === 'forgot-password' ||
			data.route.view === 'reset-password'
			? null
			: (data as Signed),
	);

	// Who else has the admin open. Connects after the page loaded, and stays connected across pages.
	const live = setLive(new Live());
	const liveOn = $derived(signed?.live === true);
	$effect(() => {
		if (signed) live.go(livePath(data.route));
	});
	$effect(() => (liveOn ? live.start() : undefined));
	const sectionNames = $derived(
		Object.fromEntries([
			...(signed?.nav ?? []).map((n) => [n.slug, n.label]),
			...(signed?.globals ?? []).map((n) => [`_global_${n.slug}`, n.label]),
		]) as Record<string, string>,
	);

	/** Phones: the sidebar is a drawer over the page. */
	let navOpen = $state(false);
	/** Wider screens: the sidebar can be hidden to give the page the whole width. Remembered per browser. */
	let sidebarCollapsed = $state(false);
	let navQuery = $state('');
	let accountOpen = $state(false);
	let accountButton = $state<HTMLButtonElement>();
	let accountMenu = $state<HTMLDivElement>();

	/** Opens upward from the account button at the bottom of the sidebar, as wide as the button. */
	function accountToggled(event: ToggleEvent) {
		accountOpen = event.newState === 'open';
		if (!accountOpen || !accountButton || !accountMenu) return;
		const button = accountButton.getBoundingClientRect();
		accountMenu.style.left = `${button.left}px`;
		accountMenu.style.width = `${button.width}px`;
		accountMenu.style.bottom = `${window.innerHeight - button.top + 4}px`;
		accountMenu.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
	}
	let menuBtn = $state<HTMLButtonElement>();
	let navEl = $state<HTMLElement>();

	const SIDEBAR_KEY = 'kitcms:sidebar-collapsed';
	$effect(() => {
		try {
			sidebarCollapsed = localStorage.getItem(SIDEBAR_KEY) === '1';
		} catch {
			// storage blocked: start expanded
		}
	});
	function toggleSidebar() {
		sidebarCollapsed = !sidebarCollapsed;
		try {
			localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? '1' : '0');
		} catch {
			// not remembered
		}
	}

	// Mobile drawer: focus moves into it when it opens, Escape (or leaving it) closes it and
	// returns focus to the menu button.
	function closeNav(restoreFocus = false) {
		if (!navOpen) return;
		navOpen = false;
		if (restoreFocus) menuBtn?.focus();
	}
	function toggleNav() {
		navOpen = !navOpen;
		if (navOpen) {
			// After the nav is displayed.
			queueMicrotask(() => {
				const first = navEl?.querySelector<HTMLElement>('nav a[aria-current="page"], nav a');
				if (navEl && navEl.offsetParent !== null) first?.focus();
			});
		}
	}
	function onNavFocusOut(e: FocusEvent) {
		const to = e.relatedTarget as Node | null;
		if (to && !navEl?.contains(to) && to !== menuBtn) navOpen = false;
	}

	// Nav grouped by `group`; ungrouped collections first. A global with a `group` joins that group, after
	// its collections; globals without one are listed under "Globals".
	interface GroupItem {
		kind: 'collection' | 'global';
		slug: string;
		label: string;
	}
	const groups = $derived.by(() => {
		if (!signed) return [];
		const byGroup: Record<string, GroupItem[]> = {};
		for (const item of signed.nav)
			(byGroup[item.group ?? ''] ??= []).push({ kind: 'collection', slug: item.slug, label: item.label });
		for (const item of signed.globals)
			if (item.group)
				(byGroup[item.group] ??= []).push({ kind: 'global', slug: item.slug, label: item.label });
		return Object.entries(byGroup).sort(([groupA], [groupB]) => compareGroups(groupA, groupB));
	});
	// Ungrouped first, then `admin.groupOrder`'s groups in its order, then the rest alphabetically.
	function compareGroups(groupA: string, groupB: string): number {
		if (groupA === '' || groupB === '') return groupA === '' ? (groupB === '' ? 0 : -1) : 1;
		const order = signed?.groupOrder ?? [];
		const rankA = order.indexOf(groupA);
		const rankB = order.indexOf(groupB);
		if (rankA !== -1 || rankB !== -1) return rankA === -1 ? 1 : rankB === -1 ? -1 : rankA - rankB;
		return groupA.localeCompare(groupB);
	}
	const ungroupedGlobals = $derived(signed ? signed.globals.filter((item) => !item.group) : []);
	// Plugin panels: grouped by `group` (own section), ungrouped ones under "Plugins".
	const panelGroups = $derived.by(() => {
		if (!signed) return [];
		const by: Record<string, Signed['panels']> = {};
		for (const p of signed.panels ?? []) (by[p.group || 'Plugins'] ??= []).push(p);
		return Object.entries(by);
	});
	const activePanel = $derived(
		data.route.view === 'panel' ? `${data.route.plugin}/${data.route.panel}` : undefined,
	);
	const activeSlug = $derived('collection' in data.route ? data.route.collection : undefined);
	const activeGlobal = $derived('global' in data.route ? data.route.global : undefined);

	interface MenuLink {
		key: string;
		label: string;
		href: string;
		current: boolean;
		/** The collection or global it opens, to show who is there. */
		section?: string;
	}
	interface MenuSection {
		key: string;
		heading: string;
		links: MenuLink[];
	}
	const menuSections = $derived.by((): MenuSection[] => {
		if (!signed) return [];
		const sections: MenuSection[] = [
			{
				key: 'dashboard',
				heading: '',
				links: [
					{
						key: 'dashboard',
						label: 'Dashboard',
						href: adminHref(''),
						current: data.route.view === 'dashboard',
					},
				],
			},
		];
		for (const [group, items] of groups) {
			sections.push({
				key: `collections:${group}`,
				heading: group,
				links: items.map((item) =>
					item.kind === 'global'
						? {
								key: `global:${item.slug}`,
								label: item.label,
								href: globalHref(item.slug),
								current: item.slug === activeGlobal,
								section: `_global_${item.slug}`,
							}
						: {
								key: item.slug,
								label: item.label,
								href: collectionHref(item.slug),
								current: item.slug === activeSlug,
								section: item.slug,
							},
				),
			});
		}
		if (ungroupedGlobals.length > 0) {
			sections.push({
				key: 'globals',
				heading: 'Globals',
				links: ungroupedGlobals.map((item) => ({
					key: item.slug,
					label: item.label,
					href: globalHref(item.slug),
					current: item.slug === activeGlobal,
					section: `_global_${item.slug}`,
				})),
			});
		}
		for (const [group, items] of panelGroups) {
			const links = items.map((item) => ({
				key: `${item.plugin}/${item.id}`,
				label: item.label,
				href: panelHref(item.plugin, item.id),
				current: `${item.plugin}/${item.id}` === activePanel,
			}));
			// A panel group named like a collection group (say "Site") joins it, so the heading shows once.
			const sameGroup = sections.find((section) => section.key.startsWith('collections:') && section.heading === group);
			if (sameGroup) sameGroup.links.push(...links);
			else sections.push({ key: `panels:${group}`, heading: group, links });
		}
		return sections;
	});
	/** The search keeps links whose label matches, or every link of a section whose heading matches. */
	const visibleSections = $derived.by(() => {
		const query = navQuery.trim().toLowerCase();
		if (!query) return menuSections;
		return menuSections
			.map((section) =>
				section.heading.toLowerCase().includes(query)
					? section
					: {
							...section,
							links: section.links.filter((link) => link.label.toLowerCase().includes(query)),
						},
			)
			.filter((section) => section.links.length > 0);
	});

	function searchKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			const firstLink = visibleSections[0]?.links[0];
			if (!firstLink) return;
			event.preventDefault();
			navQuery = '';
			closeNav();
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- the hrefs come from ./links, which calls resolve()
			void goto(firstLink.href);
		} else if (event.key === 'Escape' && navQuery) {
			// Clears the search first; a second Escape closes the drawer.
			event.preventDefault();
			navQuery = '';
		}
	}
	// Edit views are also re-keyed on `updatedAt`, so the form re-seeds from the saved document
	// (server-derived values such as generated slugs show up after a save).
	const viewKey = $derived(
		data.route.view +
			('id' in data.route ? data.route.id : '') +
			('global' in data.route ? data.route.global : '') +
			((data.route.view === 'edit' || data.route.view === 'global') && 'doc' in data
				? String(data.doc.updatedAt ?? '')
				: ''),
	);
	const firstViewKey = untrack(() => viewKey);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href comes from ../links, which calls resolve() -->

<svelte:head><title>{data.title}</title></svelte:head>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && navOpen && !e.defaultPrevented && !accountOpen) {
			e.preventDefault();
			closeNav(true);
		}
	}}
/>

<div
	class="kitcms-admin"
	style:--kc-accent={data.branding.colors.accent}
	style:--kc-accent-text={data.branding.colors.accentText}
>
	{#if data.route.view === 'login'}
		<Login
			title={data.title}
			logo={data.branding.logo}
			message={form?.message}
			emailEnabled={as('login')?.emailEnabled}
		/>
	{:else if data.route.view === 'forgot-password'}
		<ForgotPassword
			title={data.title}
			logo={data.branding.logo}
			message={form?.message}
			sent={form?.resetRequested === true}
			emailEnabled={as('forgot-password')?.emailEnabled ?? false}
		/>
	{:else if data.route.view === 'reset-password'}
		<ResetPassword
			title={data.title}
			logo={data.branding.logo}
			message={form?.message}
			token={as('reset-password')?.token ?? ''}
			link={as('reset-password')?.link ?? null}
		/>
	{:else if data.route.view === 'create-first-user'}
		<FirstUser title={data.title} logo={data.branding.logo} message={form?.message} setup={as('create-first-user')?.setup} />
	{:else if signed}
		<div class="shell" data-collapsed={sidebarCollapsed}>
			{#if navOpen}
				<!-- Phones only (hidden by CSS on wider screens): tapping outside the drawer closes it. -->
				<button
					type="button"
					class="backdrop"
					tabindex="-1"
					aria-label="Dismiss navigation"
					onclick={() => closeNav(true)}
				></button>
			{/if}
			<aside
				id="kc-sidebar"
				class="sidebar"
				data-open={navOpen}
				aria-label="Sidebar"
				bind:this={navEl}
				onfocusout={onNavFocusOut}
			>
				<div class="sidebar-head">
					<a class="brand" href={adminHref('')}>
						{#if data.branding.logo}<img class="logo" src={data.branding.logo} alt="" />{/if}
						<span>{data.title}</span>
					</a>
				</div>
				<div class="sidebar-search">
					<div class="search-field">
						<span class="search-icon"><Icon name="search" size={14} /></span>
						<input
							class="kc-input"
							type="search"
							placeholder="Search"
							aria-label="Search the menu"
							autocomplete="off"
							data-testid="nav-search"
							bind:value={navQuery}
							onkeydown={searchKeydown}
						/>
					</div>
				</div>
				<nav id="kc-nav" class="nav" aria-label="Main">
					{#each visibleSections as section (section.key)}
						{#if section.heading}<span class="group">{section.heading}</span>{/if}
						{#each section.links as link (link.key)}
							<a
								href={link.href}
								aria-current={link.current ? 'page' : undefined}
								onclick={() => closeNav()}
								>{link.label}{#if link.section}<Avatars people={peopleAt(live, (at) => at.section === link.section)} size={18} />{/if}</a
							>
						{/each}
					{:else}
						<p class="kc-muted no-match">Nothing matches “{navQuery.trim()}”.</p>
					{/each}
				</nav>
				<div class="sidebar-foot">
					<!-- The account menu: logging out takes a deliberate second click. -->
					<button
						type="button"
						class="account"
						popovertarget="kc-account-menu"
						aria-haspopup="menu"
						aria-expanded={accountOpen}
						data-testid="account-menu"
						bind:this={accountButton}
					>
						<span class="who" data-testid="whoami" title={signed.user.email}
							>{signed.user.email}</span
						>
						<Icon name="chevrons-up-down" size={14} />
					</button>
					<div
						id="kc-account-menu"
						popover="auto"
						class="kc-card account-menu"
						role="menu"
						tabindex="-1"
						aria-label="Account"
						bind:this={accountMenu}
						ontoggle={accountToggled}
					>
						<p class="account-label">Signed in as <strong>{signed.user.email}</strong></p>
						<ColorPicker {live} />
						<form method="POST" action="?/logout" use:enhance>
							<button class="kc-btn kc-btn--ghost account-item" role="menuitem"
								><Icon name="log-out" />Log out</button
							>
						</form>
					</div>
				</div>
			</aside>
			<div class="main-col">
				<header class="top">
					<button
						class="kc-btn kc-btn--ghost kc-btn--icon menu"
						aria-label="Menu"
						aria-expanded={navOpen}
						aria-controls="kc-sidebar"
						bind:this={menuBtn}
						onclick={toggleNav}><Icon name="menu" size={20} /></button
					>
					<button
						class="kc-btn kc-btn--ghost kc-btn--icon collapse"
						aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
						title={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
						aria-expanded={!sidebarCollapsed}
						aria-controls="kc-sidebar"
						data-testid="sidebar-toggle"
						onclick={toggleSidebar}><Icon name="panel-left" /></button
					>
					<a class="brand top-brand" href={adminHref('')}>
						{#if data.branding.logo}<img class="logo" src={data.branding.logo} alt="" />{/if}
						<span>{data.title}</span>
					</a>
					<Online {live} sections={sectionNames} />
				</header>
				<main class="content">
					{#if data.readOnly}
						<p class="kc-alert read-only" role="status" data-testid="read-only">
							This website is paused, so changes are switched off. You can still look around.
						</p>
					{/if}
					{#if dashboard}
						<Dashboard data={dashboard} />
					{:else if list}
						{#key viewKey}<List data={list} />{/key}
					{:else if editing}
						{#key viewKey}<Edit data={editing} {form} {admin} seedForm={viewKey === firstViewKey} />{/key}
					{:else if versions}
						<Versions data={versions} {form} />
					{:else if panel}
						<Panel data={panel} />
					{/if}
				</main>
			</div>
		</div>
	{/if}
</div>

<style>
	/* Sidebar + page. The sidebar keeps the window's height and scrolls on its own; the page scrolls the window. */
	.shell {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		min-height: 100vh;
	}
	.shell[data-collapsed='true'] {
		grid-template-columns: minmax(0, 1fr);
	}
	.shell[data-collapsed='true'] .sidebar {
		display: none;
	}
	.sidebar {
		position: sticky;
		top: 0;
		height: 100vh;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		min-width: 0;
		background: var(--kc-surface);
		border-right: 1px solid var(--kc-border);
	}
	.sidebar-head {
		padding: 0.85rem 1rem 0.5rem;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		font-weight: 700;
		color: var(--kc-text);
		text-decoration: none;
	}
	.brand span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.logo {
		height: 24px;
		width: auto;
	}
	.sidebar-search {
		position: relative;
		padding: 0.25rem 0.75rem 0.5rem;
	}
	.search-field {
		position: relative;
	}
	.search-icon {
		position: absolute;
		left: 0.6rem;
		top: 50%;
		transform: translateY(-50%);
		color: var(--kc-muted);
		pointer-events: none;
	}
	.sidebar-search .kc-input {
		padding-left: 2rem;
		min-height: 2rem;
	}
	.nav {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.25rem 0.75rem 1rem;
	}
	.nav a {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.4rem 0.6rem;
		border-radius: var(--kc-radius);
		color: var(--kc-text);
		text-decoration: none;
	}
	.nav a:hover {
		background: color-mix(in srgb, var(--kc-muted) 15%, transparent);
	}
	.nav a[aria-current='page'] {
		background: var(--kc-accent);
		color: var(--kc-accent-text);
	}
	.group {
		margin-top: 0.75rem;
		padding: 0 0.6rem;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--kc-muted);
	}
	.no-match {
		margin: 0.5rem 0.6rem;
		font-size: 0.8125rem;
	}
	.sidebar-foot {
		padding: 0.5rem 0.75rem;
		border-top: 1px solid var(--kc-border);
	}
	.account {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.45rem 0.6rem;
		font: inherit;
		color: var(--kc-muted);
		background: none;
		border: 0;
		border-radius: var(--kc-radius);
		text-align: left;
		cursor: pointer;
	}
	.account:hover,
	.account[aria-expanded='true'] {
		background: color-mix(in srgb, var(--kc-muted) 15%, transparent);
		color: var(--kc-text);
	}
	/* Placed above the account button by accountToggled; the values here are where it lands if it opens
	   before the page's script has loaded (the popover works without it). */
	.account-menu {
		position: fixed;
		inset: auto;
		left: 0.75rem;
		bottom: 3.5rem;
		width: 13.5rem;
		margin: 0;
		padding: 0.25rem;
		min-width: 12rem;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.15);
	}
	.account-label {
		margin: 0;
		padding: 0.4rem 0.6rem;
		font-size: 0.8125rem;
		color: var(--kc-muted);
		overflow-wrap: anywhere;
	}
	.account-label strong {
		display: block;
		color: var(--kc-text);
		font-weight: 500;
	}
	.account-item {
		width: 100%;
		justify-content: flex-start;
	}
	.who {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.8125rem;
		color: var(--kc-muted);
	}
	.main-col {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem 0;
	}
	.menu,
	.top-brand {
		display: none;
	}
	.shell[data-collapsed='true'] .top-brand {
		display: inline-flex;
	}
	.content {
		flex: 1;
		padding: 0.5rem 1.25rem 1.25rem;
		min-width: 0;
	}
	.backdrop {
		display: none;
	}
	@media (max-width: 800px) {
		.shell,
		.shell[data-collapsed='true'] {
			grid-template-columns: minmax(0, 1fr);
		}
		.top {
			position: sticky;
			top: 0;
			z-index: 50;
			min-height: 3.5rem;
			padding: 0 0.5rem;
			background: var(--kc-surface);
			border-bottom: 1px solid var(--kc-border);
		}
		.menu {
			display: inline-flex;
			min-width: 2.75rem;
			min-height: 2.75rem;
		}
		.collapse {
			display: none;
		}
		.top-brand,
		.shell[data-collapsed='true'] .top-brand {
			display: inline-flex;
		}
		/* The sidebar becomes a drawer under the header. */
		.sidebar,
		.shell[data-collapsed='true'] .sidebar {
			display: flex;
			position: fixed;
			z-index: 45;
			top: 3.5rem;
			bottom: 0;
			left: 0;
			height: auto;
			width: min(18rem, 85vw);
			box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
		}
		.shell .sidebar[data-open='false'] {
			display: none;
		}
		.sidebar-head {
			display: none;
		}
		.sidebar-search {
			padding-top: 0.75rem;
		}
		.nav a {
			display: flex;
			align-items: center;
			min-height: 2.75rem;
		}
		.backdrop {
			display: block;
			position: fixed;
			z-index: 44;
			inset: 3.5rem 0 0 0;
			border: 0;
			padding: 0;
			background: rgb(0 0 0 / 0.4);
			cursor: default;
		}
		.content {
			padding: 1rem 0.75rem;
		}
	}
	@media (max-width: 800px), (pointer: coarse) {
		.brand,
		.account,
		.nav a,
		.sidebar-search .kc-input {
			min-height: 2.75rem;
		}
	}
</style>
