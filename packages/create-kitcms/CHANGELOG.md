# create-kitcms

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- 3585a43: Live editing: several people can work on the same document in the admin.

  - See who is online and which page they are on, in the top bar, the sidebar, lists and the document itself.
  - The field someone types in is theirs until they leave it. Others see the text appear, and can take over.
  - Everyone has a colour, which they can change in the account menu (a new `editorColor` field on the auth collection).
  - Autosave stores only your own changes, and access rules decide which live changes a person sees.

  It runs on one Durable Object and needs a binding in `wrangler.jsonc`: see "From 0.1 to 0.2" in the upgrade guide. Without the binding, the admin works as before.

- d35ae46: Safer migrations, updates and caching.

  **After upgrading**, follow "From 0.1 to 0.2" in the upgrade guide: run `kitcms migrate:protect`, create a migration, and add the live editing binding to `wrangler.jsonc`.

  - Migrations: a migration that rebuilds a table (a changed default or type) no longer deletes the rows linked to it on D1 (passwords, sessions, versions) or clears relationships. `migrate:create` adds the steps that keep them, `migrate:protect` adds them to older migrations, and `migrate` refuses a pending one without them. Adding a field in the same migration, and turning drafts on for a collection with versions, also work now.
  - **Breaking:** `update` and `updateGlobal` without `draft` no longer publish a pending draft or an unpublished document. Pass `publish: true` (Local API, RPC and REST) to publish.
  - **Breaking:** updates keep fields that were left out at every level, also inside groups and rows. Send `null` to clear a field. This also stops an editor's save from erasing nested fields they may not see.
  - Updates of different fields at the same moment are all kept. The new `ifUnchangedSince` option refuses a stale save with a `CONFLICT` error (409), and the admin uses it: it warns when someone else changed the document and lets you reload or save anyway.
  - Edge cache: pages, REST and RPC no longer share entries, so a rule that checks `req.source` can't be bypassed. Anonymous RPC reads are now cached, as documented.
  - Admin: a field error found only by the server (such as a duplicate slug) no longer crashes the edit page, and a later successful save no longer puts the refused values back into the form.
  - **Breaking:** reading drafts needs admin access (`access.admin`), not just a signed-in user.
  - Users: the last admin can't be deleted or demoted, and emails are stored in lower case, so they are unique whatever their case.
  - Sign-in through `/api/auth/sign-in/email` is now limited per email too, and takes JSON only. Per-IP limits count an IPv6 /64 as one client. Old rate-limit rows are deleted over time.
  - Published lists no longer read the whole table (new index on collections with drafts).
  - Admin search and `like` work with long text and every script. A query with too many conditions is a 400, not a 500.
  - Values of nested fields removed from the config are no longer returned.
  - A title that isn't in English letters no longer saves a page without a slug, or with a slug of only its English part: publishing asks for one.
  - Rich text: node and mark types named like built-in object properties can't crash a page.
  - A relationship or upload can become `hasMany`: the migration turns each stored ID into a list. `migrate:create` refuses the opposite change, which would lose IDs.
  - Admin search in collections with drafts looks at the latest draft, so you find a document by the title you see.
  - Documents added to an orderable collection at the same moment no longer share a place.

- 3a40b8f: Setup token for the first admin. Set the Worker secret `KITCMS_SETUP_TOKEN` (16 characters or more) and only someone who knows it can create the first admin on a new site. `admin.requireSetupToken: true` refuses the first admin until the secret is set. Sites that already have users don't change.

## 0.1.5

No changes in this release.

## 0.1.4

No changes in this release.

## 0.1.3

### Patch Changes

- b9039fa: The templates' `deploy` script now builds before `wrangler deploy`. Before, `pnpm run deploy` uploaded whatever was in `.svelte-kit/cloudflare` (or failed on a fresh checkout).
- e85389c: READMEs link to their pages on kitcms.dev/docs. `create-kitcms` ends with a link to the deploy guide and a reminder to create the admin account right after the first deploy.

## 0.1.2

No changes in this release.

## 0.1.1

### Patch Changes

- 9d754da: Validate the project name length (3-58 characters) before scaffolding. It doubles as the Worker, D1 and R2 bucket name, and R2 rejects names shorter than 3 characters, which broke `pnpm install` for short names like `t2`. Prompted names are asked again; names passed as an argument exit with an error.

## 0.1.0

### Minor Changes

- db7d444: Phase 1 core MVP:

  - Config and field definitions (`defineConfig`, `collection`, `fields`) with type inference for `locals.cms` and the client.
  - D1 pipeline for the Local API: access, hooks, validation and D1, with `where`, `depth` and `_refs` delete protection.
  - Better Auth admin sign-in, the first-user screen, and R2 uploads with a media library.
  - Admin UI with components for every v1 field type except rich text (its Tiptap editor comes next).
  - Service Binding RPC (`KitcmsRPC`), the typed `@kitcms/client`, `kitcms generate:types`, the migrations CLI, and `create-kitcms` with the `blank` template.

- fbda014: Phase 2 website essentials:

  - Globals (`global()`, `cms.findGlobal` / `updateGlobal`, admin `/admin/globals/:slug`).
  - Orderable collections (`orderable: true`, drag-to-sort, `cms.move`) and locked collections (`admin.locked`), plus `kitcms seed` with `defineSeed`.
  - Drafts, publish, autosave, version history and restore (`versions`), with drafts hidden from public reads.
  - Inline live preview registered in `src/kitcms.admin.ts` (`defineAdmin`, `useRelation`). **Breaking:** `block({ admin: { preview } })` is removed; register previews in `kitcms.admin.ts`.
  - Rich text field (Tiptap, admin only) and `@kitcms/core/richtext` (`toHTML`, `toPlainText`).
  - Admin branding (`admin.branding`: logo, accent colors).
  - REST fallback API at `/api/collections/*` and `/api/globals/*` (`rest: false` turns it off). **Breaking:** the app's api route must re-export `GET, POST, PATCH, DELETE`.
  - RPC writes (`create`, `update`, `delete`, `move`, `unpublish`, `updateGlobal`) for `as: 'system'` callers only; `findGlobal`; draft reads system-only. The client is typed for all of them.
  - Opt-in edge cache for anonymous published reads (`cache: { ttl }`), D1 read replication through the Sessions API, and Smart Placement in the templates.
  - `create-kitcms --template website`.

- ca0ac7a: Phase 3 plugins and Phase 4 hardening:

  - Plugin API: `defineConfig({ plugins: [...] })`. A plugin is `{ name, config(config) => config }`, applied when the config is sanitized.
  - Composite indexes: `collection({ indexes: [{ fields, unique? }] })`. A composite UNIQUE violation is reported on its last column.
  - `@kitcms/plugin-seo`: `seo()`, `getMeta()`, `<SeoHead>` and `<SerpPreview>` (from `@kitcms/plugin-seo/svelte`).
  - `create-kitcms` pins the templates' `@kitcms/*` dependencies to the published versions when it is packed.

- 3190c67: The `website` template is redesigned: mobile first, accessible mobile menu, a neutral re-brandable token system (theme colours in Site settings), and three selectable designs each for the header, footer, pages, blog list and posts, chosen in Site settings → Design and overridable per page.
