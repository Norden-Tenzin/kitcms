import { describe, expect, it } from 'vitest';
import { block, collection } from '../config/collection';
import { fields as f } from '../config/fields';
import { sanitizeConfig } from '../config/sanitize';
import { convertRelations } from './relations';

const { collections } = sanitizeConfig({
	collections: [
		collection({ slug: 'users', auth: true, fields: {} }),
		collection({
			slug: 'posts',
			fields: {
				many: f.relationship({ relationTo: 'posts', hasMany: true }),
				one: f.relationship({ relationTo: 'posts' }),
				rows: f.array({ fields: { many: f.relationship({ relationTo: 'posts', hasMany: true }) } }),
				blocks: f.blocks({ blocks: [block({ slug: 'a', fields: { many: f.relationship({ relationTo: 'posts', hasMany: true }) } })] }),
			},
		}),
	],
});
const { fields } = collections.find((c) => c.slug === 'posts')!;

describe('convertRelations', () => {
	it('wraps a single id where a list is expected, at every depth', () => {
		const doc = { many: 'A', rows: [{ id: 'r', many: 'B' }], blocks: [{ id: 'b', blockType: 'a', many: 'C' }, { blockType: 'gone', many: 'D' }] };
		expect(convertRelations(fields, doc)).toEqual({
			many: ['A'],
			rows: [{ id: 'r', many: ['B'] }],
			blocks: [{ id: 'b', blockType: 'a', many: ['C'] }, { blockType: 'gone', many: 'D' }],
		});
	});

	it('unwraps a list of one, and never drops ids from a longer one', () => {
		expect(convertRelations(fields, { one: ['A'] })).toEqual({ one: 'A' });
		expect(convertRelations(fields, { one: [] })).toEqual({ one: null });
		expect(convertRelations(fields, { one: ['A', 'B'] })).toEqual({ one: ['A', 'B'] });
		expect(convertRelations(fields, { many: ['A'], one: 'B' })).toEqual({ many: ['A'], one: 'B' });
	});
});
