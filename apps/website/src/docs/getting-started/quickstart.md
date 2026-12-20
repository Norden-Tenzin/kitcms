---
title: Quickstart
description: From an empty folder to a live site, with commands you can copy.
order: 1
---

You need Node.js 22.12 or newer and pnpm. See [Requirements](./requirements.md).

## Create the project

```sh
pnpm create kitcms@latest my-site
```

It copies a template, installs the packages and sets up a local database. It may ask which template to use: `blank` is fine to start with.

## Run it

```sh
cd my-site
pnpm dev
```

Open `http://localhost:5173/admin` and create the first admin account. D1, R2 and live editing all run on your machine, so you don't need a Cloudflare account yet.

## Add a field

Content types live in `src/kitcms.config.ts`. Add a line to the `pages` collection:

```ts title="src/kitcms.config.ts"
fields: {
	title: f.text({ required: true }),
	intro: f.textarea(), // new
```

Then make the migration and apply it. The field is now in the admin and in your types.

```sh
pnpm db:generate add-intro
pnpm db:migrate
```

## Put it online

This needs the Workers Paid plan. Sign in, then create the database and the bucket:

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create my-site
pnpm exec wrangler r2 bucket create my-site
```

Copy the database ID from the output into `wrangler.jsonc`. Then set up the tables:

```sh
pnpm db:migrate --remote
```

Set two secrets. Use a different random value for each, for example from `openssl rand -hex 32`. Keep the setup token: it proves the new site is yours.

```sh
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put KITCMS_SETUP_TOKEN
```

Deploy:

```sh
pnpm run deploy
```

Open `/admin` on your new address, enter the setup token and create your account.

## Where to go next

- [Your first collection](./first-collection.md) adds a blog and shows it on a page.
- [Local API](../content/local-api.md) is how your pages read content.
- [Live editing](../configuration/live-editing.md) shows how people edit together.
- [Custom domains](../deploy/custom-domains.md) puts the site on your own address.

kitcms is free and open source. If it helps you, [star it on GitHub](https://github.com/Norden-Tenzin/kitcms): it helps other people find it.
