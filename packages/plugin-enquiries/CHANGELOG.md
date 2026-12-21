# @kitcms/plugin-enquiries

## 0.2.1

### Patch Changes

- @kitcms/core@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [3585a43]
- Updated dependencies [d35ae46]
- Updated dependencies [3a40b8f]
  - @kitcms/core@0.2.0

## 0.1.5

### Patch Changes

- Updated dependencies [33e0c54]
  - @kitcms/core@0.1.5

## 0.1.4

### Patch Changes

- Updated dependencies [eb5b03b]
  - @kitcms/core@0.1.4

## 0.1.3

### Patch Changes

- e85389c: READMEs link to their pages on kitcms.dev/docs. `create-kitcms` ends with a link to the deploy guide and a reminder to create the admin account right after the first deploy.
- Updated dependencies [e85389c]
  - @kitcms/core@0.1.3

## 0.1.2

### Patch Changes

- 73cdd61: Settings that differ per deployment can be functions resolved per request, from the Worker env and the site's own content: `email.from`, `email.replyTo` and `admin.title` in the config, the enquiry forms' `notify` and `turnstile.siteKey`, and the entitlements panel's `manageUrl`. Plugin endpoints and panels get a `runtime` context (`{ env, cms }`, where `cms` reads as the system and cannot write) to resolve their own options. `resolveValue`, `Resolvable` and `RuntimeContext` are exported from `@kitcms/core`.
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

- a783bb6: New `@kitcms/plugin-enquiries`: contact and booking enquiry forms defined in code, a public submit endpoint (strict validation, same-origin, size and per-IP rate limits, honeypot, optional Cloudflare Turnstile), an admin-only `submissions` collection, email notifications through core's email adapter, and an `EnquiryForm` Svelte component that works with and without JavaScript.

### Patch Changes

- Updated dependencies [db7d444]
- Updated dependencies [fbda014]
- Updated dependencies [ca0ac7a]
- Updated dependencies [6a989aa]
- Updated dependencies [7fd9d05]
  - @kitcms/core@0.1.0
