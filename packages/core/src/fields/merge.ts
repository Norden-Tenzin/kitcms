// Partial updates: a field that is missing from the input keeps its stored value, at every level.

import type { SanitizedField } from '../config/sanitized';
import { isPlainObject } from './traverse';

type Data = Record<string, unknown>;

function rowFields(field: SanitizedField, row: Data): readonly SanitizedField[] | undefined {
	if (field.type === 'array') return field.fields;
	if (field.type === 'blocks') return field.blocks.find((b) => b.slug === row.blockType)?.fields;
	return undefined;
}

/** The stored row an incoming row updates: same `id` and, for blocks, the same type. */
function storedRow(field: SanitizedField, row: Data, stored: unknown): Data | undefined {
	if (!Array.isArray(stored) || typeof row.id !== 'string' || row.id === '') return undefined;
	const match = (stored as unknown[]).find((r): r is Data => isPlainObject(r) && r.id === row.id);
	return match && (field.type === 'array' || match.blockType === row.blockType) ? match : undefined;
}

/**
 * Returns `stored` with `incoming` applied:
 * - a missing field keeps its stored value, also inside groups and inside rows (matched by `id`);
 * - to clear a field, send `null`;
 * - a list is the whole list: rows missing from it are deleted, rows without a known `id` are new;
 * - `json` and `richText` values are replaced whole.
 * Nothing in the result is shared with `stored` or `incoming`.
 */
export function mergeFields(fields: readonly SanitizedField[], stored: Data, incoming: Data): Data {
	const out: Data = structuredClone(stored);
	for (const field of fields) {
		if (!Object.hasOwn(incoming, field.name)) continue;
		const value = incoming[field.name];
		const old = stored[field.name];
		if (field.type === 'group' && isPlainObject(value)) {
			out[field.name] = mergeFields(field.fields, isPlainObject(old) ? old : {}, value);
		} else if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
			out[field.name] = value.map((row: unknown) => {
				const children = isPlainObject(row) ? rowFields(field, row) : undefined;
				const match = isPlainObject(row) ? storedRow(field, row, old) : undefined;
				if (!isPlainObject(row) || !children || !match) return structuredClone(row);
				const merged = mergeFields(children, match, row);
				return { id: row.id, ...(field.type === 'blocks' ? { blockType: row.blockType } : {}), ...merged };
			});
		} else out[field.name] = structuredClone(value);
	}
	return out;
}

/** "No value" for a field, spelled out, so field access can still protect what is inside a container. */
function emptyValue(field: SanitizedField): unknown {
	if (field.type === 'group') return Object.fromEntries(field.fields.map((f) => [f.name, emptyValue(f)]));
	if (field.type === 'array' || field.type === 'blocks') return [];
	if (field.type === 'checkbox') return false;
	if ((field.type === 'relationship' || field.type === 'upload') && field.hasMany) return [];
	return null;
}

/**
 * Spells out what a write clears (mutates `data`), so that write access sees it and nothing is kept by
 * `mergeFields` by accident: a group sent as `null` becomes its fields, each empty. With `whole` (restoring
 * a version), fields missing inside groups and rows are cleared too: the version is the complete content.
 */
export function spellOutCleared(fields: readonly SanitizedField[], data: Data, whole = false, nested = false): void {
	for (const field of fields) {
		if (!Object.hasOwn(data, field.name)) {
			if (whole && nested) data[field.name] = emptyValue(field);
			continue;
		}
		const value = data[field.name];
		if (field.type === 'group') {
			if (value === null) data[field.name] = emptyValue(field);
			else if (isPlainObject(value)) spellOutCleared(field.fields, value, whole, true);
		} else if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
			for (const row of value as unknown[]) {
				const children = isPlainObject(row) ? rowFields(field, row) : undefined;
				if (isPlainObject(row) && children) spellOutCleared(children, row, whole, true);
			}
		}
	}
}

/**
 * A stored document without nested values the config no longer defines. Columns disappear with their
 * field, but JSON containers keep old keys, and those have no read rule any more. Shares values with `doc`.
 */
export function pruneUnknown(fields: readonly SanitizedField[], doc: Data, nested = false): Data {
	const out: Data = nested ? {} : { ...doc };
	for (const field of fields) {
		if (!Object.hasOwn(doc, field.name)) continue;
		const value = doc[field.name];
		if (field.type === 'group' && isPlainObject(value)) out[field.name] = pruneUnknown(field.fields, value, true);
		else if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
			out[field.name] = value.map((row: unknown) => {
				if (!isPlainObject(row)) return row;
				const head: Data = {};
				if ('id' in row) head.id = row.id;
				if (field.type === 'blocks' && 'blockType' in row) head.blockType = row.blockType;
				return { ...head, ...pruneUnknown(rowFields(field, row) ?? [], row, true) };
			});
		} else out[field.name] = value;
	}
	return out;
}
