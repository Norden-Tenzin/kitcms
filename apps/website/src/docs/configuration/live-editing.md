---
title: Live editing
description: See who is online and edit the same document together, one person per field.
order: 9
---

This page explains what editors see when several people use the admin at once, and how to set it up in an app.

## What editors see

- **Who is online.** The top bar shows everyone in the admin. Open it to see which page each person is on.
- **Who is where.** Avatars appear next to collections in the sidebar, on rows in lists and next to the title of an open document.
- **One person per field.** The field someone is typing in gets an outline in their colour with their name, and nobody else can type there. Every other field stays free.
- **Changes as they happen.** Text someone else types shows up in your form right away, before it is saved.
- **Blocks and rows** that someone is in can't be moved or removed by others until they leave.

A field becomes free when its editor moves on, closes the page, or has not typed for 3 minutes. To get in sooner, click the field and choose **Take over**. The other person is told, and can copy the text they had.

Everyone gets a colour of their own and can pick any other in the account menu. It is saved in the `editorColor` field of the auth collection.

## Who sees what

Access rules apply to live changes too. A field that someone may not read is never sent to them, and nobody sees that it is being edited. A field that someone may not update can't be changed through live editing.

Use **field access** (`access.read` on the field) to hide a value. A collection read hook that removes a value does not run on live changes, because they are not a read from the database.

Saving works as always: each person's own changes are saved under their name and go through access rules, hooks and validation.

## Setup

New projects have it. It needs `kitcms()` and `kitcmsAdapter()` in `vite.config.ts`, and this in `wrangler.jsonc`:

```jsonc title="wrangler.jsonc"
{
	"durable_objects": { "bindings": [{ "name": "KITCMS_LIVE", "class_name": "KitcmsLive" }] },
	"migrations": [{ "tag": "kitcms-live-v1", "new_sqlite_classes": ["KitcmsLive"] }]
}
```

If your Worker already has Durable Objects, add the binding and the migration to your lists. Keep your own migrations first.

Live editing uses one [Durable Object](https://developers.cloudflare.com/durable-objects/), which is also available on the Workers Free plan. It sleeps while nobody types. Your content is not kept there: it holds who is online and changes that are not saved yet.

## Without it

Remove both entries to turn live editing off in an app that was never deployed with them. The admin then works as before: if someone else changed the document, it warns you when you save and lets you reload or save anyway. The same happens when an editor loses the connection.

In an app that was deployed with it, also add a migration with `"deleted_classes": ["KitcmsLive"]`, as Cloudflare requires for every Durable Object you remove.

## Deploying

Cloudflare applies a Durable Object migration only with `wrangler deploy`. The first time you add it, a preview upload (`wrangler versions upload`, which Workers Builds uses for branches) fails until the production deploy has run once.
