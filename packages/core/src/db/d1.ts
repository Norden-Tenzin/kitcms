// The D1 implementation of `DbAdapter`. Statements are lazy: each method builds Drizzle queries
// and a mapper; `batch()` flattens every query of every statement into ONE `d1.batch()` call
// (one round trip, atomic) and slices the results back per statement.
import { and, asc, desc, eq, getTableColumns, getTableName, inArray, max, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { COLUMN_TYPES, ORDER_FIELD, STATUS_FIELD, VERSIONS_SUFFIX, type SanitizedCollection, type SanitizedConfig } from '../config/sanitized';
import type { WhereInput } from '../config/where';
import { QueryError, ValidationError } from '../errors';
import { getTables, type AnyTable } from '../schema/drizzle';
import { REFS_TABLE } from '../schema/spec';
import { StaleRowError, type DbAdapter, type IncomingRef, type Ref, type Row, type SelectArgs, type Stmt, type VersionRow } from './adapter';
import { convertRelations } from '../fields/relations';
import { MAX_IN_VALUES, TEXT_TYPES, compileWhere } from './where';

/** Rows per `_refs` insert statement: 5 bound params each, plus the guard, under D1's 100 limit. */
const REFS_CHUNK = 18;
/** Drizzle drops negative limits, so "no limit" is a number larger than any table. */
const NO_LIMIT = 2_147_483_647;

// Drizzle query builders are lazy thenables; the adapter only batches them.
type Query = object;

class DbStmt<T> implements Stmt<T> {
	declare readonly '~result'?: T;
	constructor(
		readonly queries: Query[],
		/** Maps this statement's raw results (one per query, in order) to its value. */
		readonly map: (results: unknown[]) => T,
	) {}
}

function asStmt<T>(s: Stmt<T>): DbStmt<T> {
	if (!(s instanceof DbStmt)) throw new Error('kitcms: statement was not created by this adapter.');
	return s;
}

/**
 * `d1` is the raw binding or a `D1DatabaseSession` (read replication, §13.10): Drizzle only calls
 * `prepare`/`batch`, which both have. Tables are cached per config by `getTables`, so creating an
 * adapter per request is just wrapping.
 */
export function createD1Adapter(config: SanitizedConfig, d1: D1Database | D1DatabaseSession): DbAdapter {
	const tables = getTables(config);
	// Drizzle's d1 driver is typed for `D1Database`; a session has the same prepare/batch surface.
	const db = drizzle(d1 as D1Database);
	const refsTable = tables[REFS_TABLE]!;
	const refCols = refsTable as unknown as Record<string, SQLiteColumn>;
	// Globals are keyed by their table slug (`_global_<slug>`); the Local API resolves public slugs.
	const collections = new Map([...config.collections, ...config.globals].map((c) => [c.slug, c]));

	function ctxOf(slug: string): { col: SanitizedCollection; table: AnyTable } {
		const col = collections.get(slug);
		const table = tables[slug];
		if (!col || !table) throw new QueryError(`Unknown collection "${slug}".`);
		return { col, table };
	}

	function condition(slug: string, where: WhereInput | undefined): SQL | undefined {
		const { col, table } = ctxOf(slug);
		return compileWhere({ collection: col, table, refs: refsTable }, where);
	}

	/** `draftSearch`: the text of the draft when there is a newer one, else of the document. */
	function searched({ collection, draftSearch }: Pick<SelectArgs, 'collection' | 'draftSearch'>): SQL | undefined {
		if (!draftSearch) return undefined;
		const { col, table } = ctxOf(collection);
		const { table: vt, cols } = versionsOf(collection);
		return or(
			...draftSearch.fields.map((name) => {
				const field = col.fields.find((f) => f.name === name);
				if (!field || !TEXT_TYPES.has(field.type)) throw new QueryError(`Can't search "${name}".`);
				const draft = sql`(select ifnull(json_extract(${cols.version}, ${`$."${name}"`}), '') from ${vt} where ${cols.parent} = ${table.id} and ${cols.latest} = 1 and ${cols.updatedAt} > ${table.updatedAt})`;
				return sql`instr(lower(coalesce(${draft}, ${table[name] as SQLiteColumn})), lower(${draftSearch.text})) > 0`;
			}),
		);
	}

	// ----- row conversion -------------------------------------------------------------------

	function plain(raw: Record<string, unknown>): Record<string, unknown> {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(raw)) out[k] = v instanceof Date ? v.toISOString() : v;
		return out;
	}
	const toDoc = (slug: string) => {
		const { fields } = ctxOf(slug).col;
		return (raw: Record<string, unknown>): Row => convertRelations(fields, plain(raw)) as Row;
	};

	function toDb(table: AnyTable, doc: Record<string, unknown>): Record<string, unknown> {
		const columns = getTableColumns(table);
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(doc)) {
			const column = Object.hasOwn(columns, k) ? columns[k] : undefined;
			if (!column || v === undefined) continue;
			if (column.dataType === 'date' && typeof v === 'string') {
				const d = new Date(v);
				if (Number.isNaN(d.getTime())) throw new ValidationError([{ path: k, message: 'Invalid date' }]);
				out[k] = d;
			} else out[k] = v;
		}
		return out;
	}

	const one = (slug: string) => (results: unknown[]): Row | null => {
		const rows = results[0] as Record<string, unknown>[];
		return rows[0] ? toDoc(slug)(rows[0]) : null;
	};

	// ----- execution ------------------------------------------------------------------------

	function mapError(err: unknown): unknown {
		for (let e: unknown = err, i = 0; e && i < 5; i++) {
			const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
			if (/integer overflow/.test(msg)) return new StaleRowError('The document changed.');
			if (/too many SQL variables|Expression tree is too large/.test(msg)) return new QueryError('The query has too many conditions.');
			const m = /UNIQUE constraint failed: ([^:]+)/.exec(msg);
			if (m) {
				// Composite unique indexes report every column; the error goes on the LAST one
				// (e.g. `(category, slug)` → `slug`).
				const last = m[1]!.split(',').at(-1)!.trim();
				const column = last.slice(last.lastIndexOf('.') + 1);
				return new ValidationError([{ path: column, message: 'Must be unique' }]);
			}
			e = (e as { cause?: unknown }).cause;
		}
		return err;
	}

	async function batch(stmts: readonly Stmt<unknown>[]): Promise<unknown[]> {
		const list = stmts.map(asStmt);
		const queries = list.flatMap((s) => s.queries);
		let results: unknown[] = [];
		if (queries.length) {
			try {
				results = (await db.batch(queries as never)) as unknown[];
			} catch (err) {
				throw mapError(err);
			}
		}
		let at = 0;
		return list.map((s) => {
			const slice = results.slice(at, at + s.queries.length);
			at += s.queries.length;
			return s.map(slice);
		});
	}

	// ----- reads ----------------------------------------------------------------------------

	function orderBy(slug: string, sort: string[] | undefined): SQL[] {
		const { col, table } = ctxOf(slug);
		const columnFields = new Set(
			col.fields.filter((f) => (COLUMN_TYPES as readonly string[]).includes(f.type)).map((f) => f.name),
		);
		const order: SQL[] = [];
		let dir = asc;
		for (const key of sort ?? []) {
			const desc_ = key.startsWith('-');
			const name = desc_ ? key.slice(1) : key;
			const system =
				name === 'id' ||
				name === 'createdAt' ||
				name === 'updatedAt' ||
				(col.orderable && name === ORDER_FIELD) ||
				(name === STATUS_FIELD && col.versions !== false && col.versions.drafts !== false);
			if (!system && !columnFields.has(name)) {
				throw new QueryError(`Can't sort by "${name}" on collection "${slug}".`);
			}
			dir = desc_ ? desc : asc;
			order.push(dir(table[name] as SQLiteColumn));
		}
		order.push(dir(table.id as SQLiteColumn));
		return order;
	}

	function select(args: SelectArgs): Stmt<Row[]> {
		const { table } = ctxOf(args.collection);
		const order = orderBy(args.collection, args.sort);
		let q = db.select().from(table).where(and(condition(args.collection, args.where), searched(args))).orderBy(...order);
		if (args.limit !== undefined) q = q.limit(args.limit) as typeof q;
		else if (args.offset) q = q.limit(NO_LIMIT) as typeof q; // SQLite needs a LIMIT to take an OFFSET
		if (args.offset) q = q.offset(args.offset) as typeof q;
		return new DbStmt([q], (r) => (r[0] as Record<string, unknown>[]).map(toDoc(args.collection)));
	}

	function selectByIds(slug: string, ids: string[], where?: WhereInput): Stmt<Row[]> {
		const { table } = ctxOf(slug);
		const extra = condition(slug, where);
		const unique = [...new Set(ids)];
		const queries: Query[] = [];
		// The extra filter (a read rule) has parameters of its own, and D1 allows 100 per statement.
		const size = Math.max(1, MAX_IN_VALUES - db.select().from(table).where(extra).toSQL().params.length);
		for (let i = 0; i < unique.length; i += size) {
			const chunk = unique.slice(i, i + size);
			queries.push(
				db.select().from(table).where(and(inArray(table.id as SQLiteColumn, chunk), extra)),
			);
		}
		return new DbStmt(queries, (results) =>
			results.flatMap((r) => (r as Record<string, unknown>[]).map(toDoc(slug))),
		);
	}

	function count(args: Pick<SelectArgs, 'collection' | 'where' | 'draftSearch'>): Stmt<number> {
		const { table } = ctxOf(args.collection);
		const q = db
			.select({ n: sql<number>`count(*)` })
			.from(table)
			.where(and(condition(args.collection, args.where), searched(args)));
		return new DbStmt([q], (r) => Number((r[0] as { n: number }[])[0]?.n ?? 0));
	}

	// ----- writes ---------------------------------------------------------------------------

	function insert(slug: string, doc: Row): Stmt<Row> {
		const { table } = ctxOf(slug);
		const q = db.insert(table).values(toDb(table, doc) as never).returning();
		return new DbStmt([q], (r) => {
			const row = one(slug)(r);
			if (!row) throw new Error(`kitcms: insert into "${slug}" returned no row.`);
			return row;
		});
	}

	function update(slug: string, id: string, values: Partial<Row>, where?: WhereInput): Stmt<Row | null> {
		const { table } = ctxOf(slug);
		const cond = and(eq(table.id as SQLiteColumn, id), condition(slug, where));
		const set = toDb(table, values);
		delete set.id;
		if (Object.keys(set).length === 0) {
			// Nothing to write: behave as "return the row if it matches".
			return new DbStmt([db.select().from(table).where(cond).limit(1)], one(slug));
		}
		return new DbStmt([db.update(table).set(set as never).where(cond).returning()], one(slug));
	}

	function assertUnchanged(slug: string, read: Row, latest: VersionRow | null): Stmt<void> {
		const { col, table } = ctxOf(slug);
		const ms = (iso: string) => new Date(iso).getTime();
		const same = [sql`${table.id} = ${read.id}`, sql`${table.updatedAt} = ${ms(read.updatedAt)}`];
		if (col.versions !== false && col.versions.drafts !== false) {
			const { table: vt, cols } = versionsOf(slug);
			same.push(
				sql`${table[STATUS_FIELD]} = ${read[STATUS_FIELD]}`,
				sql`(select max(${cols.updatedAt}) from ${vt} where ${cols.parent} = ${read.id} and ${cols.latest} = 1) is ${latest ? ms(latest.updatedAt) : null}`,
			);
		}
		// SQLite can't raise an error outside a trigger. `abs()` of the smallest integer overflows, which
		// fails the statement and rolls the batch back; one more than that is fine.
		const q = db
			.select({ ok: sql`abs(-9223372036854775807 - 1 + count(*))` })
			.from(table)
			.where(and(...same));
		return new DbStmt([q], () => undefined);
	}

	function del(slug: string, id: string, where?: WhereInput): Stmt<Row | null> {
		const { table } = ctxOf(slug);
		const cond = and(eq(table.id as SQLiteColumn, id), condition(slug, where));
		return new DbStmt([db.delete(table).where(cond).returning()], one(slug));
	}

	// ----- order (§13.2) --------------------------------------------------------------------

	function orderCol(slug: string): SQLiteColumn {
		const { col, table } = ctxOf(slug);
		if (!col.orderable) throw new QueryError(`Collection "${slug}" is not orderable.`);
		return table[ORDER_FIELD] as SQLiteColumn;
	}

	function maxOrder(slug: string): Stmt<string | null> {
		const { table } = ctxOf(slug);
		const q = db.select({ m: max(orderCol(slug)) }).from(table);
		return new DbStmt([q], (r) => ((r[0] as { m: string | null }[])[0]?.m ?? null));
	}

	function orderNeighbour(
		slug: string,
		targetId: string,
		side: 'before' | 'after',
		excludeId: string,
		where?: WhereInput,
	): Stmt<{ key: string | null; neighbour: string | null } | null> {
		const { table } = ctxOf(slug);
		const order = orderCol(slug);
		const name = sql.identifier(getTableName(table));
		// `o` aliases the inner scan; the qualified outer column refers to the target row (drizzle drops
		// table qualifiers on columns in single-table selects, so it is written out here).
		const neighbour =
			side === 'after'
				? sql<string | null>`(select min(o."_order") from ${name} as o where o."_order" > ${name}."_order" and o."id" <> ${excludeId})`
				: sql<string | null>`(select max(o."_order") from ${name} as o where o."_order" < ${name}."_order" and o."id" <> ${excludeId})`;
		const q = db
			.select({ key: order, neighbour })
			.from(table)
			.where(and(eq(table.id as SQLiteColumn, targetId), condition(slug, where)))
			.limit(1);
		return new DbStmt([q], (r) => {
			const row = (r[0] as { key: string | null; neighbour: string | null }[])[0];
			return row ? { key: row.key ?? null, neighbour: row.neighbour ?? null } : null;
		});
	}

	// ----- _refs ----------------------------------------------------------------------------

	function setRefs(
		fromCollection: string,
		fromId: string,
		refs: Ref[],
		guard?: { updatedAt: string },
	): Stmt<void> {
		const { table } = ctxOf(fromCollection);
		const owner = (id: string) => eq(refCols.fromId!, id);
		const fromColl = eq(refCols.fromCollection!, fromCollection);
		let exists: SQL | undefined;
		if (guard) {
			const ms = new Date(guard.updatedAt).getTime();
			if (!Number.isFinite(ms)) throw new QueryError('setRefs: invalid guard.updatedAt.');
			exists = sql`exists (select 1 from ${table} where ${table.id} = ${fromId} and ${table.updatedAt} = ${ms})`;
		}
		const queries: Query[] = [
			db.delete(refsTable).where(and(fromColl, owner(fromId), exists)),
		];
		for (let i = 0; i < refs.length; i += REFS_CHUNK) {
			const chunk = refs.slice(i, i + REFS_CHUNK);
			if (!exists) {
				queries.push(
					db.insert(refsTable).values(
						chunk.map((r) => ({
							fromCollection,
							fromId,
							path: r.path,
							toCollection: r.toCollection,
							toId: r.toId,
						})) as never,
					),
				);
			} else {
				const rows = sql.join(
					chunk.map((r) => sql`(${fromCollection}, ${fromId}, ${r.path}, ${r.toCollection}, ${r.toId})`),
					sql`, `,
				);
				// `db.run(sql)` isn't batchable on the D1 driver, so go through insert ... select.
				queries.push(
					db.insert(refsTable).select(sql`select * from (values ${rows}) where ${exists}` as never),
				);
			}
		}
		return new DbStmt(queries, () => undefined);
	}

	function deleteRefsFrom(fromCollection: string, fromId: string): Stmt<void> {
		return new DbStmt(
			[db.delete(refsTable).where(and(eq(refCols.fromCollection!, fromCollection), eq(refCols.fromId!, fromId)))],
			() => undefined,
		);
	}

	function refsTo(
		toCollection: string,
		toId: string,
		limit: number,
	): Stmt<{ refs: IncomingRef[]; total: number }> {
		const cond = and(
			eq(refCols.toCollection!, toCollection),
			eq(refCols.toId!, toId),
			or(ne(refCols.fromCollection!, toCollection), ne(refCols.fromId!, toId)),
		);
		const rows = db
			.select({
				fromCollection: refCols.fromCollection!,
				fromId: refCols.fromId!,
				path: refCols.path!,
			})
			.from(refsTable)
			.where(cond)
			.orderBy(asc(refCols.fromCollection!), asc(refCols.fromId!), asc(refCols.path!))
			.limit(limit);
		const total = db.select({ n: sql<number>`count(*)` }).from(refsTable).where(cond);
		return new DbStmt([rows, total], (r) => ({
			refs: r[0] as IncomingRef[],
			total: Number((r[1] as { n: number }[])[0]?.n ?? 0),
		}));
	}

	// ----- versions (§13.4) -----------------------------------------------------------------

	function versionsOf(slug: string): { table: AnyTable; cols: Record<string, SQLiteColumn> } {
		const { col } = ctxOf(slug);
		const table = tables[slug + VERSIONS_SUFFIX];
		if (col.versions === false || !table) throw new QueryError(`Collection "${slug}" has no versions.`);
		return { table, cols: table as unknown as Record<string, SQLiteColumn> };
	}

	const toVersion = (slug: string) => {
		const { fields } = ctxOf(slug).col;
		return (raw: Record<string, unknown>): VersionRow => {
			const v = plain(raw) as unknown as VersionRow;
			convertRelations(fields, v.version);
			return v;
		};
	};

	function insertVersion(slug: string, v: VersionRow): Stmt<void> {
		const { table } = versionsOf(slug);
		return new DbStmt([db.insert(table).values(toDb(table, v as never) as never)], () => undefined);
	}

	function clearLatest(slug: string, parent: string): Stmt<void> {
		const { table, cols } = versionsOf(slug);
		return new DbStmt(
			[db.update(table).set({ latest: false } as never).where(and(eq(cols.parent!, parent), eq(cols.latest!, true)))],
			() => undefined,
		);
	}

	function pruneVersions(slug: string, parent: string, keep: number): Stmt<void> {
		const { table, cols } = versionsOf(slug);
		const newest = db
			.select({ id: cols.id! })
			.from(table)
			.where(eq(cols.parent!, parent))
			.orderBy(desc(cols.createdAt!), desc(cols.id!))
			.limit(keep);
		return new DbStmt(
			[db.delete(table).where(and(eq(cols.parent!, parent), eq(cols.latest!, false), notInArray(cols.id!, newest)))],
			() => undefined,
		);
	}

	function updateVersion(
		slug: string,
		versionId: string,
		values: { version: Record<string, unknown>; updatedAt: string },
	): Stmt<void> {
		const { table, cols } = versionsOf(slug);
		return new DbStmt(
			[db.update(table).set(toDb(table, values) as never).where(eq(cols.id!, versionId))],
			() => undefined,
		);
	}

	function latestVersions(slug: string, parents: string[]): Stmt<VersionRow[]> {
		const { table, cols } = versionsOf(slug);
		const unique = [...new Set(parents)];
		const queries: Query[] = [];
		for (let i = 0; i < unique.length; i += MAX_IN_VALUES) {
			queries.push(
				db
					.select()
					.from(table)
					.where(and(inArray(cols.parent!, unique.slice(i, i + MAX_IN_VALUES)), eq(cols.latest!, true))),
			);
		}
		return new DbStmt(queries, (results) =>
			results.flatMap((r) => (r as Record<string, unknown>[]).map(toVersion(slug))),
		);
	}

	function listVersions(
		slug: string,
		parent: string,
		limit: number,
		offset: number,
	): Stmt<{ docs: VersionRow[]; total: number }> {
		const { table, cols } = versionsOf(slug);
		const rows = db
			.select()
			.from(table)
			.where(eq(cols.parent!, parent))
			.orderBy(desc(cols.createdAt!), desc(cols.id!))
			.limit(limit)
			.offset(offset);
		const total = db.select({ n: sql<number>`count(*)` }).from(table).where(eq(cols.parent!, parent));
		return new DbStmt([rows, total], (r) => ({
			docs: (r[0] as Record<string, unknown>[]).map(toVersion(slug)),
			total: Number((r[1] as { n: number }[])[0]?.n ?? 0),
		}));
	}

	function versionById(slug: string, versionId: string): Stmt<VersionRow | null> {
		const { table, cols } = versionsOf(slug);
		return new DbStmt([db.select().from(table).where(eq(cols.id!, versionId)).limit(1)], (r) => {
			const row = (r[0] as Record<string, unknown>[])[0];
			return row ? toVersion(slug)(row) : null;
		});
	}

	return {
		select,
		selectByIds,
		insertVersion,
		clearLatest,
		pruneVersions,
		updateVersion,
		latestVersions,
		listVersions,
		versionById,
		count,
		insert,
		update,
		assertUnchanged,
		delete: del,
		setRefs,
		deleteRefsFrom,
		refsTo,
		maxOrder,
		orderNeighbour,
		bookmark: () => ('getBookmark' in d1 ? d1.getBookmark() : null),
		batch: ((stmts: readonly Stmt<unknown>[]) => batch(stmts)) as DbAdapter['batch'],
		run: async <T>(stmt: Stmt<T>) => (await batch([stmt]))[0] as T,
	};
}
