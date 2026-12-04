import { describe, expect, it } from 'vitest';
import type { ClientField } from '@kitcms/core/client';
import { emptyRow } from '../src/lib/fields/rows';

const field = (overrides: Record<string, unknown>) =>
	({ name: 'x', label: 'X', required: false, admin: {}, ...overrides }) as unknown as ClientField;

describe('emptyRow', () => {
	it('starts a new row with the fields’ plain defaults', () => {
		const row = emptyRow([
			field({
				name: 'design',
				type: 'select',
				required: true,
				options: [{ label: 'A', value: 'a' }],
				defaultValue: 'a',
			}),
			field({ name: 'showTitle', type: 'checkbox', defaultValue: true }),
			field({ name: 'count', type: 'number', defaultValue: 3 }),
			field({
				name: 'tags',
				type: 'array',
				fields: [],
				defaultValue: [{ id: 't1', label: 'one' }],
			}),
		]);
		expect(row).toMatchObject({
			design: 'a',
			showTitle: true,
			count: 3,
			tags: [{ id: 't1', label: 'one' }],
		});
		expect(typeof row.id).toBe('string');
	});

	it('falls back to the empty value without a default, and copies defaults (rows never share them)', () => {
		const list = field({ name: 'tags', type: 'array', fields: [], defaultValue: [{ id: 't1' }] });
		const first = emptyRow([
			field({ name: 'title', type: 'text' }),
			field({ name: 'on', type: 'checkbox' }),
			list,
		]);
		const second = emptyRow([list]);
		expect(first.title).toBeNull();
		expect(first.on).toBe(false);
		expect(first.tags).not.toBe(second.tags);
	});
});
