---
title: Deploy in 5 minutes
description: The shortest path from a local project to a live Worker.
order: 6
---

This page lists the commands that put a new project on Cloudflare. [Deploy and operate](../deploy/index.md) explains each step.

You need the [Workers Paid plan](./requirements.md) and `wrangler login`.

## Steps

1. Create the resources, if the scaffolder did not (`--create-resources`). Put the database ID into `wrangler.jsonc`.

   ```sh
   pnpm exec wrangler d1 create my-site
   pnpm exec wrangler r2 bucket create my-site
   ```

2. Apply the migrations to the production database:

   ```sh
   pnpm db:migrate --remote
   ```

3. Set the secret that signs sessions, and a setup token that proves the new site is yours. Use two different random values, for example from `openssl rand -hex 32`:

   ```sh
   pnpm exec wrangler secret put BETTER_AUTH_SECRET
   pnpm exec wrangler secret put KITCMS_SETUP_TOKEN
   ```

4. Build and deploy (the `deploy` script builds first):

   ```sh
   pnpm run deploy
   ```

5. Open `/admin` on the `workers.dev` URL, enter the setup token and create your admin account.

Without a setup token, create your account right away: until a user exists, anyone who finds the page can.

## Next

- [Custom domains](../deploy/custom-domains.md), which the edge cache needs.
- [Upgrading](../deploy/upgrading.md).
