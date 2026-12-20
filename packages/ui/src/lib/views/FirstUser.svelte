<script lang="ts">
	// Shown once, while the auth collection is empty: creates the first admin user.
	import { enhance } from '$app/forms';

	let {
		title,
		logo,
		message,
		setup = 'open',
	}: {
		title: string;
		logo?: string;
		message?: string;
		setup?: 'open' | 'token' | 'missing';
	} = $props();
</script>

<main class="auth">
	{#if setup === 'missing'}
		<section class="kc-card" data-testid="setup-missing">
			{#if logo}<img class="logo" src={logo} alt={title} />{/if}
			<h1>{title}</h1>
			<p>
				This site needs a setup token before the first admin can be created, so nobody else can
				claim it.
			</p>
			<p class="kc-muted">
				In the Cloudflare dashboard, open this Worker, go to Settings, then Variables and Secrets,
				and add a secret named
				<code>KITCMS_SETUP_TOKEN</code> with at least 16 characters. Then reload this page.
			</p>
		</section>
	{:else}
		<form class="kc-card" method="POST" action="?/createFirstUser" use:enhance>
			{#if logo}<img class="logo" src={logo} alt={title} />{/if}
			<h1>{title}</h1>
			<p class="kc-muted">Create the first admin user.</p>
			{#if message}<p class="kc-alert" role="alert" data-testid="error">{message}</p>{/if}
			<label>
				Name
				<input class="kc-input" name="name" autocomplete="name" required />
			</label>
			<label>
				Email
				<input class="kc-input" name="email" type="email" autocomplete="username" required />
			</label>
			<label>
				Password
				<input
					class="kc-input"
					name="password"
					type="password"
					autocomplete="new-password"
					minlength="8"
					required
				/>
			</label>
			{#if setup === 'token'}
				<label>
					Setup token
					<input
						class="kc-input"
						name="setupToken"
						type="password"
						autocomplete="off"
						required
						aria-describedby="setup-help"
					/>
					<small id="setup-help" class="kc-muted"
						>The <code>KITCMS_SETUP_TOKEN</code> you chose when you deployed this site.</small
					>
				</label>
			{/if}
			<button class="kc-btn kc-btn--primary">Create account</button>
		</form>
	{/if}
</main>

<style>
	.auth {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: 1rem;
	}
	form,
	section {
		display: grid;
		gap: 0.9rem;
		width: min(100%, 22rem);
		padding: 1.5rem;
	}
	label {
		display: grid;
		gap: 0.3rem;
		font-weight: 500;
	}
	small {
		font-weight: 400;
	}
	code {
		overflow-wrap: anywhere;
	}
	p {
		margin: 0;
	}
	.logo {
		height: 2.5rem;
		width: auto;
		justify-self: start;
	}
</style>
