// Puts the current launch content into a database that already has a home page:
//   pnpm db:refresh           (local D1)
//   pnpm db:refresh:remote    (the real site)
// It REPLACES the home page's sections and the menu and footer links, and publishes the page. Everything
// else stays. The old home page is kept in its version history, where it can be restored.
import { defineSeed } from '@kitcms/core';
import { siteDefaults } from '#lib/site-defaults.ts';
import { homeMeta, homeSections } from './content/home.ts';

export default defineSeed(async ({ cms, log }) => {
	const home = await cms.findOne('pages', { where: { slug: { equals: 'home' } } });
	if (!home) throw new Error('No home page yet. Run pnpm db:seed instead.');
	// `meta` comes from the SEO plugin, so it is not in the inferred type.
	await cms.update('pages', home.id, { sections: homeSections, ...{ meta: homeMeta } }, { publish: true });
	await cms.updateGlobal('site', {
		nav: siteDefaults.nav,
		footerColumns: siteDefaults.footerColumns,
		footerNote: siteDefaults.footerNote,
	});
	log('Home page, menu and footer updated.');
});
