// Stored relationship values after a config change between one and many (`hasMany`). Columns are converted
// by the migration (../cli/protect.ts). Values inside groups, rows, blocks and saved versions are JSON,
// which migrations don't see: they are converted here, when read, and stored in the new form on the next save.

import type { SanitizedField } from '../config/sanitized';
import { isPlainObject } from './traverse';

type Data = Record<string, unknown>;

/** Converts the relationship values in `data` (mutates it, and returns it). */
export function convertRelations<T extends Data>(fields: readonly SanitizedField[], data: T): T {
	const doc: Data = data;
	for (const field of fields) {
		const value = doc[field.name];
		if (value === null || value === undefined) continue;
		if (field.type === 'relationship' || field.type === 'upload') {
			if (field.hasMany && typeof value === 'string') doc[field.name] = value === '' ? [] : [value];
			// Several ids for a single field are left as they are: dropping some is the editor's decision.
			else if (!field.hasMany && Array.isArray(value) && value.length < 2) doc[field.name] = (value as unknown[])[0] ?? null;
		} else if (field.type === 'group' && isPlainObject(value)) convertRelations(field.fields, value);
		else if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
			for (const row of value as unknown[]) {
				if (!isPlainObject(row)) continue;
				const children = field.type === 'array' ? field.fields : field.blocks.find((b) => b.slug === row.blockType)?.fields;
				if (children) convertRelations(children, row);
			}
		}
	}
	return data;
}
