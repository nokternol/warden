import type { ReadinessFinding } from '@contract/readiness';
import {
  type ContentType,
  DataTypes,
  dataTypeOf,
  type Filter,
  FilterSchema,
  MintedIdListSchema,
  RangeValueSchema,
  type RuleKey,
  RuleKeySchema,
  TextListSchema,
} from '@contract/schemas';
import { isOfferedRule, scope } from '@contract/scope';
import { eq } from 'drizzle-orm';
import { mediaQueries, mediaQueryFilterValues } from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';
import { ConflictError, NotFoundError, ValidationError } from '../../kernel/errors';
import {
  type FilterAnswer,
  type FilterReadiness,
  filterAnswer,
  findingsFor,
  getRule,
  type ReadinessInputs,
} from '../media';

export type { Filter };

export interface MediaQueryValue {
  name: string;
  contentType: ContentType;
  filters: Filter[];
}

/** Whether a saved query's filters can be trusted, from filter readiness. */
export interface QueryHealth {
  /** Every reason the query's filters cannot be trusted. */
  findings: ReadinessFinding[];
  queryList: FilterAnswer['queryList'];
}

/**
 * A saved query: its name, the content type whose rules apply, and its filters, all of which a
 * title must meet; with its database identity and whether its filters can be trusted. An
 * automation uses it as an included or an excluded query.
 */
export interface MediaQueryRecord {
  id: number;
  name: string;
  contentType: ContentType;
  filters: Filter[];
  health: QueryHealth;
  createdAt: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** One data type's filter value as a stored filter row's text: written on save, read back exactly. */
interface StoredValueCodec {
  read: (text: string) => Filter['value'];
  write: (value: Filter['value']) => string;
}

/** A stored value its data type cannot read is a defect in stored data, not a caller's mistake. */
function invalidStoredValue(text: string): Error {
  return new Error(`Stored filter value '${text}' does not read back as its rule's value`);
}

/**
 * Each data type's stored value codec. Reading is exact — a boolean reads only `'true'`/`'false'`,
 * a number only non-empty finite numeric text, a range or instance-scoped value only JSON that its
 * schema accepts, text as stored — so anything else is a defect and errors.
 */
const STORED_VALUE_CODECS: { [T in keyof typeof DataTypes]: StoredValueCodec } = {
  [DataTypes.string]: { read: (text) => text, write: (value) => String(value) },
  [DataTypes['string-list']]: {
    read: (text) => TextListSchema.parse(JSON.parse(text)),
    write: (value) => JSON.stringify(value),
  },
  [DataTypes.boolean]: {
    read: (text) => {
      if (text !== 'true' && text !== 'false') throw invalidStoredValue(text);
      return text === 'true';
    },
    write: (value) => String(value),
  },
  [DataTypes.number]: {
    read: (text) => {
      if (text.trim() === '' || !Number.isFinite(Number(text))) throw invalidStoredValue(text);
      return Number(text);
    },
    write: (value) => String(value),
  },
  [DataTypes.range]: {
    read: (text) => RangeValueSchema.parse(JSON.parse(text)),
    write: (value) => JSON.stringify(value),
  },
  [DataTypes['instance-ids']]: {
    read: (text) => MintedIdListSchema.parse(JSON.parse(text)),
    write: (value) => JSON.stringify(value),
  },
};

/** The stored codec for a filter's rule's data type. A rule that does not apply to the query's
 *  content type is a data defect, like a value that does not read back. */
function storedCodecFor(ruleKey: RuleKey, contentType: ContentType): StoredValueCodec {
  const rule = getRule(ruleKey, contentType);
  if (!rule) throw new Error(`Stored filter rule '${ruleKey}' does not apply to '${contentType}'`);
  return STORED_VALUE_CODECS[dataTypeOf(rule.key)];
}

/** A stored row read back as a filter: its value decoded exactly by its data type's codec, then the
 *  filter parsed through the contract's schema. */
function decodeStoredFilter(
  stored: { ruleKey: string; value: string },
  contentType: ContentType
): Filter {
  const ruleKey = RuleKeySchema.parse(stored.ruleKey);
  return FilterSchema.parse({
    ruleKey,
    value: storedCodecFor(ruleKey, contentType).read(stored.value),
  });
}

function computeHealth(
  inputs: ReadinessInputs,
  list: { queryId?: number; filters: Filter[]; contentType: ContentType }
): QueryHealth {
  const findings = findingsFor(inputs, list);
  return { findings, queryList: filterAnswer(findings).queryList };
}

/** SQLite's refusal of a write that would break a foreign key, however the driver wraps it. */
function isForeignKeyViolation(err: unknown): boolean {
  for (let e: unknown = err; e instanceof Error; e = (e as { cause?: unknown }).cause) {
    if (/FOREIGN KEY constraint failed/.test(e.message)) return true;
  }
  return false;
}

// ─── Service ──────────────────────────────────────────────────────────────────

export class MediaQueryService {
  private readonly db: DrizzleDb;
  private readonly filterReadiness: FilterReadiness;

  constructor({ db, filterReadiness }: { db: DrizzleDb; filterReadiness: FilterReadiness }) {
    this.db = db;
    this.filterReadiness = filterReadiness;
  }

  async list(): Promise<MediaQueryRecord[]> {
    const rows = await this.db.select().from(mediaQueries).orderBy(mediaQueries.createdAt);
    const fvRows = await this.db.select().from(mediaQueryFilterValues);

    const inputs = await this.filterReadiness.readInputs();

    const contentTypeByQueryId = new Map<number, ContentType>(
      rows.map((row) => [row.id, row.contentType as ContentType])
    );

    // Group filter value rows by mediaQueryId
    const filtersByQueryId = new Map<number, Filter[]>();
    for (const fv of fvRows) {
      const contentType = contentTypeByQueryId.get(fv.mediaQueryId);
      if (!contentType) continue;
      const entry = decodeStoredFilter(fv, contentType);
      const arr = filtersByQueryId.get(fv.mediaQueryId) ?? [];
      arr.push(entry);
      filtersByQueryId.set(fv.mediaQueryId, arr);
    }

    return rows.map((row) => {
      const filters = filtersByQueryId.get(row.id) ?? [];
      const health = computeHealth(inputs, {
        queryId: row.id,
        filters,
        contentType: row.contentType as ContentType,
      });
      return {
        id: row.id,
        name: row.name,
        contentType: row.contentType as ContentType,
        filters,
        health,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  async create(draft: MediaQueryValue): Promise<MediaQueryRecord> {
    // The contract has already checked each filter's shape. Saving adds only what is not shape:
    // the rule applies to this content type, and it is offered.
    for (const { ruleKey } of draft.filters) {
      if (!getRule(ruleKey, draft.contentType)) {
        throw new ValidationError(
          `Filter key '${ruleKey}' is not valid for contentType '${draft.contentType}'`
        );
      }
      if (!isOfferedRule(scope, ruleKey)) {
        throw new ValidationError(`Filter key '${ruleKey}' is not offered`);
      }
    }

    const [row] = await this.db
      .insert(mediaQueries)
      .values({ name: draft.name.trim(), contentType: draft.contentType })
      .returning();

    if (draft.filters.length > 0) {
      await this.db.insert(mediaQueryFilterValues).values(
        draft.filters.map(({ ruleKey, value }) => ({
          mediaQueryId: row.id,
          ruleKey,
          value: storedCodecFor(ruleKey, draft.contentType).write(value),
        }))
      );
    }

    const health = computeHealth(await this.filterReadiness.readInputs(), {
      queryId: row.id,
      filters: draft.filters,
      contentType: draft.contentType,
    });

    return {
      id: row.id,
      name: row.name,
      contentType: row.contentType as ContentType,
      filters: draft.filters,
      health,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async getById(id: number): Promise<MediaQueryRecord> {
    const [row] = await this.db.select().from(mediaQueries).where(eq(mediaQueries.id, id));
    if (!row) throw new NotFoundError(`Query ${id} not found`);

    const fvRows = await this.db
      .select()
      .from(mediaQueryFilterValues)
      .where(eq(mediaQueryFilterValues.mediaQueryId, id));

    const filters: Filter[] = fvRows.map((fv) =>
      decodeStoredFilter(fv, row.contentType as ContentType)
    );

    const health = computeHealth(await this.filterReadiness.readInputs(), {
      queryId: row.id,
      filters,
      contentType: row.contentType as ContentType,
    });

    return {
      id: row.id,
      name: row.name,
      contentType: row.contentType as ContentType,
      filters,
      health,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** Refused while an automation uses the query: the database restricts the delete. */
  async delete(id: number): Promise<void> {
    const [row] = await this.db
      .delete(mediaQueries)
      .where(eq(mediaQueries.id, id))
      .returning()
      .catch((err: unknown) => {
        throw isForeignKeyViolation(err)
          ? new ConflictError(
              "This query is used by an automation, so it can't be deleted. Delete the automation first."
            )
          : err;
      });
    if (!row) throw new NotFoundError(`Query ${id} not found`);
  }
}
