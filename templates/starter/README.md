# kitcms starter

A [kitcms](https://kitcms.dev) site on Cloudflare: an admin at `/admin` with pages, media and live editing.

It runs on your own Cloudflare account and uses:

- **Workers** for the site and the admin
- **D1** for content and users
- **R2** for uploaded files
- **Durable Objects** for live editing: who is online, and editing the same page together

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Norden-Tenzin/kitcms/tree/main/templates/starter)

> **Needs the Workers Paid plan.** Password hashing takes more CPU time than the Free plan allows.

## Deploy with the button

1. Click the button and sign in to Cloudflare. It copies this project into your own GitHub or GitLab account.
2. Fill in the two secrets. Make each a different random value, for example with `openssl rand -hex 32`:
   - `BETTER_AUTH_SECRET` signs sign-in sessions.
   - `KITCMS_SETUP_TOKEN` proves the new site is yours. **Keep a copy:** you need it in step 4.
3. Deploy. Cloudflare creates the D1 database, the R2 bucket, the Durable Object and the Worker, then sets up the tables.
4. Open `/admin` on your new site, enter the setup token and create your admin account.

After that the setup token does nothing, and you can delete it. Every push to your repository deploys again.

## Work on it

```sh
pnpm install
cp .dev.vars.example .dev.vars   # then set BETTER_AUTH_SECRET to any long text
pnpm db:migrate                  # set up the local database
pnpm dev                         # http://localhost:5173/admin
```

Your content types are in `src/kitcms.config.ts`. After changing them, run `pnpm db:generate <name>`, read the new file in `migrations/`, run `pnpm db:migrate`, and commit it. The next deploy applies it to the live database.

[Documentation](https://kitcms.dev/docs) · made with kitcms 0.2.0
