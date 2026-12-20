---
title: Upgrading
description: Move a kitcms app to a newer version safely, and what the semver policy promises.
order: 5
---

This page shows how to upgrade the kitcms packages in an app and what to check each time.

## How versions work

All `@kitcms/*` packages and `create-kitcms` release together under one version number, so `@kitcms/core` and `@kitcms/ui` always match. Upgrade them together.

The full promise is in the [semver and upgrade policy](../reference/semver.md).

## Upgrade steps

1. **Read the changelog.** Each package has a `CHANGELOG.md`. A release that needs a schema change or code change says so, with upgrade steps.
2. **Bump all kitcms packages together**, then install:

   ```sh
   pnpm up @kitcms/core @kitcms/ui @kitcms/client @kitcms/plugin-seo --latest
   ```

   List the ones your app uses.
3. **Check your project.** Run `pnpm exec kitcms info`, `pnpm check` and your tests.
4. **Regenerate types** if you use them in a headless consumer: `pnpm types`.
5. **Migrate if needed.** If the changelog mentions a schema change, generate and review a migration:

   ```sh
   pnpm db:generate upgrade
   ```

   A release that changes the database mapping ships a migration path. If an upgrade produces a migration you did not expect, stop and read it before applying.
6. **Apply and deploy**, in this order:

   ```sh
   pnpm exec kitcms migrate --remote
   pnpm run deploy
   ```

## From 0.1 to 0.2

Do all of this on your own machine first. Your site keeps running on 0.1 until the last step.

### 1. Back up and bump

Save a copy of the production database, with your own database name, and keep it out of git:

```sh
pnpm exec wrangler d1 export my-site --remote --output backup-0.1.sql
```

Then bump all kitcms packages together, as in [Upgrade steps](#upgrade-steps).

### 2. Protect older migrations

```sh
pnpm exec kitcms migrate:protect
```

It edits migrations that rebuild a table, so they keep linked data such as passwords and version history. If it says "All migrations are safe", there is nothing to do. Otherwise review the SQL files it changed. `kitcms migrate` refuses to run a pending migration that needs this step.

### 3. Create the upgrade migration

```sh
pnpm db:generate upgrade
pnpm db:migrate
```

For an app with no other changes it has only `DROP INDEX`, `CREATE INDEX` and one `ALTER TABLE` that adds `editorColor` to your users. If you see a `DROP TABLE`, your config has another change in it: check that you meant it.

### 4. Turn on live editing

Add this to `wrangler.jsonc`. Without it the admin works, but people don't see each other. See [Live editing](../configuration/live-editing.md).

```jsonc title="wrangler.jsonc"
"durable_objects": { "bindings": [{ "name": "KITCMS_LIVE", "class_name": "KitcmsLive" }] },
"migrations": [{ "tag": "kitcms-live-v1", "new_sqlite_classes": ["KitcmsLive"] }],
```

### 5. Check your code

If your site only reads content, skip the first three.

- **Publishing.** Search for `update(` and `updateGlobal(` on collections and globals with drafts. They no longer publish a draft. Add `{ publish: true }` where you mean to publish.
- **Clearing fields.** Leaving a nested field out of an update now keeps it. Send `null` to clear it.
- **Reading drafts.** `draft: true` now needs someone who may use the admin. Use `overrideAccess` in trusted server code.
- **Links that editors type.** Pass them through `safeHref`, which drops `javascript:` links. If you started from the `website` template, change `src/lib/Link.svelte`:

  ```ts
  import { safeHref } from '@kitcms/core/richtext';

  let { href: raw, class: className, children, ...rest }: HTMLAnchorAttributes = $props();
  const href = $derived(safeHref(raw) ?? undefined);
  ```

### 6. Try it locally

Run `pnpm check`, then `pnpm dev`. Check that:

- you can sign in with your old password,
- a page with drafts still shows its history,
- a page open in two tabs shows the same text as you type.

### 7. Deploy

```sh
pnpm db:migrate --remote
pnpm run deploy
```

Use `pnpm run deploy` (`wrangler deploy`) for this first one. Preview uploads, which Workers Builds uses for branches, fail until it has run once, because of the new Durable Object.

## Before 1.0

While kitcms is at `0.x`, a **minor** release (`0.1` to `0.2`) may include breaking changes, written up with upgrade steps in its changeset. A **patch** release (`0.1.0` to `0.1.1`) never breaks. Pin the minor you use, for example `~0.1.0`, and move between minors on purpose.

## Headless setups

A consumer Worker's `@kitcms/client` and the CMS Worker's `@kitcms/core` deploy separately. Within a major version:

- The server accepts every method and option from earlier minors.
- The client never sends options that an older server of the same major would reject, unless you pass them.
- The error format `kitcms:<CODE>:<status>: <message>` never changes.

So deploy the CMS first, then update consumers. Do not use an option from a new client against a CMS that has not been upgraded.

## Security fixes

A patch release may tighten behaviour to fix a security problem, by failing closed. The changelog says when it does. If an access rule, auth flow or RPC call starts denying something it allowed before, check the changelog first.

## Generated files

Files with a `GENERATED` comment come from kitcms: the admin and API route files and `src/kitcms.rpc.ts`. If an upgrade changes them, the changelog says so. Compare them with a fresh scaffold (`pnpm create kitcms@latest` in a temporary directory) and copy any change.
