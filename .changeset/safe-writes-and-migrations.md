---
'@kitcms/core': minor
'@kitcms/ui': minor
'@kitcms/client': minor
'create-kitcms': minor
---

Safer migrations, updates and caching.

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
