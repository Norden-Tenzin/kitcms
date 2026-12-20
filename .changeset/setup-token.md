---
'@kitcms/core': minor
'@kitcms/ui': minor
'create-kitcms': minor
---

Setup token for the first admin. Set the Worker secret `KITCMS_SETUP_TOKEN` (16 characters or more) and only someone who knows it can create the first admin on a new site. `admin.requireSetupToken: true` refuses the first admin until the secret is set. Sites that already have users don't change.
