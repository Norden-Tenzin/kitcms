import { describe, expect, it } from 'vitest';
import { collection, defineConfig } from '../config/collection';
import { fields as f } from '../config/fields';
import { sanitizeConfig, toClientConfig } from '../config/sanitize';
import { applyChange, diffValues, keepsPlace, locate, pickLiveColor, textOn, withoutFields } from './protocol';

const config = toClientConfig(
	sanitizeConfig(
		defineConfig({
			collections: [
				collection({
					slug: 'pages',
					fields: {
						title: f.text(),
						body: f.richText(),
						seo: f.group({ fields: { text: f.text(), image: f.text() } }),
						prices: f.array({ fields: { label: f.text(), price: f.number() } }),
						sections: f.blocks({
							blocks: [
								{ slug: 'hero', fields: { heading: f.text(), links: f.array({ fields: { url: f.text() } }) } },
								{ slug: 'quote', fields: { text: f.text() } },
							],
						}),
					},
				}),
			],
		}),
	),
);
const fields = config.collections.find((c) => c.slug === 'pages')!.fields;
const doc = () => ({
	title: 'Home',
	body: null,
	seo: { text: 'a', image: 'b' },
	prices: [
		{ id: 'p1', label: 'x', price: 1 },
		{ id: 'p2', label: 'y', price: 2 },
	] as Record<string, unknown>[],
	sections: [
		{ id: 's1', blockType: 'hero', heading: 'Hi', links: [{ id: 'l.1', url: '/a' }] },
		{ id: 's2', blockType: 'quote', text: 'Q' },
	] as Record<string, unknown>[],
});

describe('paths', () => {
	it('finds the same field by index and by row id, also with a dot in the id', () => {
		const at = locate(fields, doc(), 'sections.0.links.0.url')!;
		expect(at).toMatchObject({ path: 'sections.s1.links.l%2E1.url', field: 'sections.hero.links.url' });
		const moved = doc();
		moved.sections.reverse();
		expect(locate(fields, moved, at.path)).toMatchObject({ form: 'sections.1.links.0.url' });
	});
	it('is null for rows that are gone, unknown fields and rows themselves', () => {
		for (const p of ['sections.nope.heading', 'sections.0', 'sections.0.text', 'title.x', '__proto__', 'sections.0.__proto__', '']) {
			expect(locate(fields, doc(), p), p).toBeNull();
		}
	});
});

describe('diffValues and applyChange', () => {
	it('sends one field, not the whole list, and applies it after a reorder', () => {
		const b = doc();
		b.sections[0]!.heading = 'Hello';
		b.seo.text = 'new';
		const changes = diffValues(fields, doc(), b);
		expect(changes).toEqual([
			{ path: 'seo.text', field: 'seo.text', value: 'new' },
			{ path: 'sections.s1.heading', field: 'sections.hero.heading', value: 'Hello' },
		]);
		const other = doc();
		other.sections.reverse();
		for (const c of changes) expect(applyChange(fields, other, c)).toBe(true);
		expect(other.sections[1]!.heading).toBe('Hello');
		expect(other.seo).toEqual({ text: 'new', image: 'b' });
	});
	it('sends the whole list when rows are added, removed or moved', () => {
		const b = doc();
		b.sections.reverse();
		expect(diffValues(fields, doc(), b)).toEqual([{ path: 'sections', field: 'sections', value: b.sections }]);
		const c = doc();
		c.prices.pop();
		expect(diffValues(fields, doc(), c)).toHaveLength(1);
	});
	it('keeps the field you are typing in when the list around it changes', () => {
		const mine = doc();
		mine.sections[0]!.heading = 'typing...';
		const theirs = doc().sections.reverse();
		applyChange(fields, mine, { path: 'sections', field: 'sections', value: theirs }, ['sections.s1.heading']);
		expect(mine.sections.map((s) => s.id)).toEqual(['s2', 's1']);
		expect(mine.sections[1]!.heading).toBe('typing...');
		applyChange(fields, mine, { path: 'sections.s1.heading', field: 'sections.hero.heading', value: 'theirs' }, ['sections.s1.heading']);
		expect(mine.sections[1]!.heading).toBe('typing...');
	});
	it('keeps what the sender could not see', () => {
		const mine = doc();
		applyChange(fields, mine, { path: 'prices', field: 'prices', value: [{ id: 'p2', label: 'y' }, { id: 'p1', label: 'z' }] });
		expect(mine.prices).toEqual([
			{ id: 'p2', label: 'y', price: 2 },
			{ id: 'p1', label: 'z', price: 1 },
		]);
	});
	it('refuses a change that lies about which field it is', () => {
		const mine = doc();
		expect(applyChange(fields, mine, { path: 'prices.p1.price', field: 'title', value: 0 })).toBe(false);
		expect(mine).toEqual(doc());
	});
});

describe('withoutFields', () => {
	const drop = ['prices.price', 'sections.hero.heading'];
	it('removes them at any depth and says which', () => {
		expect(withoutFields(1, 'prices.price', drop)).toEqual({ value: undefined, touched: ['prices.price'] });
		expect(withoutFields(doc().prices, 'prices', drop)).toEqual({
			value: [{ id: 'p1', label: 'x' }, { id: 'p2', label: 'y' }],
			touched: ['prices.price'],
		});
		const s = withoutFields(doc().sections, 'sections', drop);
		expect(JSON.stringify(s.value)).not.toContain('Hi');
		expect(JSON.stringify(s.value)).toContain('"text":"Q"');
	});
	it('a made-up blockType does not hide a field from it', () => {
		const { value } = withoutFields([{ id: 'p1', blockType: 'x', price: 5 }], 'prices', drop);
		expect(value).toEqual([{ id: 'p1', blockType: 'x' }]);
	});
	it('leaves other fields alone', () => {
		expect(withoutFields('t', 'title', drop)).toEqual({ value: 't', touched: [] });
	});
});

it('keepsPlace knows whether the row is still in the new list', () => {
	expect(keepsPlace('sections', doc().sections, 'sections.s1.heading')).toBe(true);
	expect(keepsPlace('sections', doc().sections.slice(1), 'sections.s1.heading')).toBe(false);
	expect(keepsPlace('sections', doc().sections, 'sections.s1.links.gone.url')).toBe(false);
	expect(keepsPlace('title', 'x', 'title')).toBe(true);
});

describe('colours', () => {
	it('gives twelve people twelve colours that are readable as a tag', () => {
		const used: string[] = [];
		for (let i = 0; i < 12; i++) used.push(pickLiveColor(used));
		expect(new Set(used).size).toBe(12);
		for (const c of used) expect(c).toMatch(/^#[0-9a-f]{6}$/);
	});
	it('ignores junk and greys', () => {
		expect(pickLiveColor([null, 'red', '#808080', 'url(x)'])).toMatch(/^#[0-9a-f]{6}$/);
	});
	it('puts black on light colours and white on dark ones', () => {
		expect(textOn('#ffe066')).toBe('#000000');
		expect(textOn('#14213d')).toBe('#ffffff');
	});
});
