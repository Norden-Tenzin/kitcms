# @kitcms/ui

## 0.1.5

### Patch Changes

- Updated dependencies [33e0c54]
  - @kitcms/core@0.1.5

## 0.1.4

### Patch Changes

- eb5b03b: Admin editor improvements and fixes:

  - Live preview in an iframe at real viewport widths, a collapsible sidebar, an account menu for logging out, and blocks and array rows as cards with a toolbar. New rows get their fields' default values, so a newly added block can be published.
  - Custom field components: a field's `admin.component` names a Svelte component registered under `fields` in `kitcms.admin.ts`; kitcms renders the label, description and error and submits the value.
  - `admin.groupOrder` lists sidebar groups first, in that order; a global with `admin.group` now appears in that group (it was always under "Globals"), and a plugin panel sharing a group's name joins it.
  - A global's edit page is titled by its label, not its slug.
  - Tabs show one panel at a time (all panels were visible).
  - Single-choice selects draw their own chevron, inset from the edge.

- Updated dependencies [eb5b03b]
  - @kitcms/core@0.1.4

## 0.1.3

### Patch Changes

- e85389c: READMEs link to their pages on kitcms.dev/docs. `create-kitcms` ends with a link to the deploy guide and a reminder to create the admin account right after the first deploy.
- Updated dependencies [e85389c]
  - @kitcms/core@0.1.3

## 0.1.2

### Patch Changes

- 73cdd61: Plugin panels can also show on the admin dashboard (`dashboard: true`), for things like an onboarding checklist. List items in panels take `done` and `todo` statuses and an optional link (`href`).
- 73cdd61: Password links by email. "Forgot your password?" on the sign-in page emails a reset link that works for one hour, and admins can create a user with "Email an invite" so the new user chooses their own password (link valid for 7 days). Links are single-use and stored only as hashes; setting a password signs the user out everywhere and cancels their other links. Requests are rate-limited, and the reply never says whether an account exists. Needs `email` in the config.
- 73cdd61: Read-only deployments: with the Worker var `KITCMS_READ_ONLY=1` (for example a site whose subscription is paused) every content write is refused with a `ReadOnlyError` (403), whoever asks, including system calls and hooks, over the Local API, REST, RPC and uploads. Reading, signing in and signing out keep working, and the admin shows a "paused" notice with no create, save or delete buttons.
- Updated dependencies [73cdd61]
- Updated dependencies [73cdd61]
- Updated dependencies [73cdd61]
- Updated dependencies [73cdd61]
- Updated dependencies [73cdd61]
- Updated dependencies [73cdd61]
  - @kitcms/core@0.1.2

## 0.1.1

### Patch Changes

- Updated dependencies [8dc2324]
  - @kitcms/core@0.1.1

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

- dc5c1a8: The admin works on phones and tablets: a menu drawer below 800px, 44px touch targets, scrolling tabs and tables, a full-screen media picker, touch-friendly row reordering and a collapsible live preview. Plugin admin panels (read-only) are rendered and listed in the navigation.

### Patch Changes

- Updated dependencies [db7d444]
- Updated dependencies [fbda014]
- Updated dependencies [ca0ac7a]
- Updated dependencies [6a989aa]
- Updated dependencies [7fd9d05]
  - @kitcms/core@0.1.0
