---
'@kitcms/core': minor
'@kitcms/ui': minor
'create-kitcms': minor
---

Live editing: several people can work on the same document in the admin.

- See who is online and which page they are on, in the top bar, the sidebar, lists and the document itself.
- The field someone types in is theirs until they leave it. Others see the text appear, and can take over.
- Everyone has a colour, which they can change in the account menu (a new `editorColor` field on the auth collection).
- Autosave stores only your own changes, and access rules decide which live changes a person sees.

It runs on one Durable Object and needs a binding in `wrangler.jsonc`: see "From 0.1 to 0.2" in the upgrade guide. Without the binding, the admin works as before.
