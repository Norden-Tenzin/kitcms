---
'@kitcms/core': patch
'@kitcms/ui': patch
---

Admin editor improvements and fixes:

- Live preview in an iframe at real viewport widths, a collapsible sidebar, an account menu for logging out, and blocks and array rows as cards with a toolbar. New rows get their fields' default values, so a newly added block can be published.
- Custom field components: a field's `admin.component` names a Svelte component registered under `fields` in `kitcms.admin.ts`; kitcms renders the label, description and error and submits the value.
- `admin.groupOrder` lists sidebar groups first, in that order; a global with `admin.group` now appears in that group (it was always under "Globals"), and a plugin panel sharing a group's name joins it.
- A global's edit page is titled by its label, not its slug.
- Tabs show one panel at a time (all panels were visible).
- Single-choice selects draw their own chevron, inset from the edge.
