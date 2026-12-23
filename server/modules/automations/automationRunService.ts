import {
  type AutomationLastRun,
  type AutomationRunStatus,
  type ContentType,
  type Freshness,
  type ItemOutcome,
  type LeftOut,
  LeftOutSchema,
  type RunItemDto,
  type RunTask,
} from '@contract/schemas';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  automationRunItems,
  automationRuns,
  automations,
  mediaIdentity,
  mediaItems,
} from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';

export interface AutomationRunDto {
  id: number;
  /** Null once the automation is deleted: its runs are kept. */
  automationId: number | null;
  automationName: string;
  task: RunTask | null;
  ranAt: Date;
  status: AutomationRunStatus;
  itemCount: number | null;
  error: string | null;
  freshness: Freshness | null;
  leftOut: LeftOut | null;
  createdAt: Date;
}

export interface RunItemPage {
  data: RunItemDto[];
  total: number;
}

/** The copies a user run acted on, by their `media_item` ids in the library copy. */
export interface RunTargets {
  contentType: ContentType;
  mediaItemIds: number[];
  /** How current the copy those ids come from was. */
  freshness?: Freshness;
  /** The titles the run left out for an unknown fact; absent when it left none out. */
  leftOut?: LeftOut;
}

export interface CreateRunData {
  automationId: number;
  status: AutomationRunStatus;
  itemCount?: number;
  error?: string;
  kind?: 'user' | 'system';
  /** The task a user run ran and the provider it ran in; absent for a system run. */
  task?: RunTask;
  targets?: RunTargets;
}

/** A window onto a listing; unset fields fall back to the first page. */
export interface PageRequest {
  limit?: number;
  offset?: number;
}

export const INTERRUPTED_RUN_ERROR =
  'Warden stopped during this run, so some of its items may have changed.';

const DEFAULT_PAGE_SIZE = 50;

/** The statuses of a run that executed: one that is neither still running nor skipped. */
const EXECUTED: AutomationLastRun['status'][] = ['success', 'error'];

export interface ListRunsOptions extends PageRequest {
  automationId?: number;
}

function toDate(value: unknown): Date {
  return value as Date;
}

function rowToDto(row: {
  id: number;
  automationId: number | null;
  automationName: string;
  taskLabel: string | null;
  providerName: string | null;
  ranAt: unknown;
  status: string;
  itemCount: number | null;
  error: string | null;
  freshnessAsOf?: number | null;
  freshnessStale?: string | null;
  leftOut?: string | null;
  createdAt: unknown;
}): AutomationRunDto {
  return {
    id: row.id,
    automationId: row.automationId,
    automationName: row.automationName,
    task:
      row.taskLabel === null || row.providerName === null
        ? null
        : { label: row.taskLabel, provider: row.providerName },
    ranAt: toDate(row.ranAt),
    status: row.status as AutomationRunStatus,
    itemCount: row.itemCount ?? null,
    error: row.error ?? null,
    freshness:
      row.freshnessStale == null
        ? null
        : { asOf: row.freshnessAsOf ?? null, stale: JSON.parse(row.freshnessStale) },
    leftOut: row.leftOut == null ? null : LeftOutSchema.parse(JSON.parse(row.leftOut)),
    createdAt: toDate(row.createdAt),
  };
}

/** The columns every run listing reads. */
const RUN_COLUMNS = {
  id: automationRuns.id,
  automationId: automationRuns.automationId,
  automationName: automationRuns.automationName,
  taskLabel: automationRuns.taskLabel,
  providerName: automationRuns.providerName,
  ranAt: automationRuns.ranAt,
  status: automationRuns.status,
  itemCount: automationRuns.itemCount,
  error: automationRuns.error,
  freshnessAsOf: automationRuns.freshnessAsOf,
  freshnessStale: automationRuns.freshnessStale,
  leftOut: automationRuns.leftOut,
  createdAt: automationRuns.createdAt,
};

/** The media item ids that share each outcome, one entry per outcome any title has. */
function idsByOutcome(outcomes: ReadonlyMap<number, ItemOutcome>): [ItemOutcome, number[]][] {
  const groups = new Map<ItemOutcome, number[]>();
  for (const [mediaItemId, value] of outcomes) {
    const ids = groups.get(value);
    if (ids) ids.push(mediaItemId);
    else groups.set(value, [mediaItemId]);
  }
  return [...groups];
}

export class AutomationRunService {
  private readonly db: DrizzleDb;

  constructor({ db }: { db: DrizzleDb }) {
    this.db = db;
  }

  /**
   * Writes the run row and its targeted source copies in one batch — a single
   * SQLite transaction, so a run is never recorded without its items.
   */
  async createRun(data: CreateRunData): Promise<AutomationRunDto> {
    const mediaItemIds = data.targets?.mediaItemIds ?? [];
    const insertRun = this.db
      .insert(automationRuns)
      .values({
        automationId: data.automationId,
        automationName: sql<string>`(SELECT ${automations.name} FROM ${automations} WHERE ${automations.id} = ${data.automationId})`,
        taskLabel: data.task?.label ?? null,
        providerName: data.task?.provider ?? null,
        ranAt: new Date(),
        status: data.status,
        itemCount: data.itemCount ?? null,
        error: data.error ?? null,
        kind: data.kind ?? 'user',
        freshnessAsOf: data.targets?.freshness?.asOf ?? null,
        freshnessStale: data.targets?.freshness
          ? JSON.stringify(data.targets.freshness.stale)
          : null,
        leftOut: data.targets?.leftOut ? JSON.stringify(data.targets.leftOut) : null,
      })
      .returning();
    const [[row]] =
      mediaItemIds.length > 0
        ? await this.db.batch([insertRun, this.linkToLatestRun(mediaItemIds)])
        : [await insertRun];

    return rowToDto(row);
  }

  /** Records that a run has started, with its targets, before anything is acted on. */
  async beginRun(data: {
    automationId: number;
    kind: 'user' | 'system';
    task?: RunTask;
    targets: RunTargets;
  }) {
    return this.createRun({
      ...data,
      status: 'running',
      itemCount: data.targets.mediaItemIds.length,
    });
  }

  /**
   * Records how the run ended and what its task did to each title, in one batch: a run is never
   * finished without its outcomes. A title missing from `outcomes` stays not confirmed.
   */
  async finishRun(
    runId: number,
    outcome: {
      status: AutomationRunStatus;
      itemCount: number;
      error?: string;
      /** Each targeted title's outcome, keyed by its media item id. */
      outcomes?: ReadonlyMap<number, ItemOutcome>;
    }
  ): Promise<AutomationRunDto> {
    const updateRun = this.db
      .update(automationRuns)
      .set({ status: outcome.status, itemCount: outcome.itemCount, error: outcome.error ?? null })
      .where(eq(automationRuns.id, runId));
    // One statement per outcome, however many titles share it: the ids go in as one JSON value.
    const updateItems = idsByOutcome(outcome.outcomes ?? new Map()).map(([value, mediaItemIds]) =>
      this.db
        .update(automationRunItems)
        .set({ outcome: value })
        .where(
          and(
            eq(automationRunItems.runId, runId),
            sql`${automationRunItems.mediaItemId} IN (SELECT value FROM json_each(${JSON.stringify(mediaItemIds)}))`
          )
        )
    );
    await this.db.batch([updateRun, ...updateItems]);
    const [row] = await this.db
      .select(RUN_COLUMNS)
      .from(automationRuns)
      .where(eq(automationRuns.id, runId));
    return rowToDto(row);
  }

  /** A run still marked running at startup was cut off: its task may have acted on some items. */
  async closeInterruptedRuns(): Promise<void> {
    await this.db
      .update(automationRuns)
      .set({ status: 'error', error: INTERRUPTED_RUN_ERROR })
      .where(eq(automationRuns.status, 'running'));
  }

  /** Each automation's last run: its latest run that executed. */
  async lastRunsOf(automationIds: number[]): Promise<Map<number, AutomationLastRun>> {
    if (automationIds.length === 0) return new Map();
    const ranked = this.db
      .select({
        automationId: automationRuns.automationId,
        ranAt: automationRuns.ranAt,
        status: automationRuns.status,
        itemCount: automationRuns.itemCount,
        error: automationRuns.error,
        rank: sql<number>`row_number() over (partition by ${automationRuns.automationId} order by ${automationRuns.ranAt} desc, ${automationRuns.id} desc)`.as(
          'rank'
        ),
      })
      .from(automationRuns)
      .where(
        and(
          inArray(automationRuns.automationId, automationIds),
          inArray(automationRuns.status, EXECUTED)
        )
      )
      .as('ranked');
    const rows = await this.db.select().from(ranked).where(eq(ranked.rank, 1));
    // Every row is one of `automationIds`, so none has an empty automationId.
    return new Map(
      rows.flatMap((row) =>
        row.automationId === null
          ? []
          : [
              [
                row.automationId,
                {
                  at: row.ranAt.toISOString(),
                  itemCount: row.itemCount ?? 0,
                  status: row.status as AutomationLastRun['status'],
                  error: row.error ?? undefined,
                },
              ] as const,
            ]
      )
    );
  }

  async countRuns(opts: Pick<ListRunsOptions, 'automationId'> = {}): Promise<number> {
    return this.db.$count(
      automationRuns,
      opts.automationId === undefined
        ? undefined
        : eq(automationRuns.automationId, opts.automationId)
    );
  }

  async listRuns(opts: ListRunsOptions = {}): Promise<AutomationRunDto[]> {
    const limit = opts.limit ?? DEFAULT_PAGE_SIZE;
    const offset = opts.offset ?? 0;

    let query = this.db
      .select(RUN_COLUMNS)
      .from(automationRuns)
      .orderBy(desc(automationRuns.ranAt), desc(automationRuns.id))
      .limit(limit)
      .offset(offset)
      .$dynamic();

    if (opts.automationId !== undefined) {
      query = query.where(eq(automationRuns.automationId, opts.automationId));
    }

    const rows = await query;
    return rows.map(rowToDto);
  }

  /**
   * Links source copies to the run row inserted earlier in the same batch.
   * Inside that write transaction the newest run id is that row's id.
   * `last_insert_rowid()` cannot name it: this INSERT … SELECT re-reads it per
   * row, and each link row it inserts moves it to that row's own rowid.
   */
  private linkToLatestRun(mediaItemIds: number[]) {
    return this.db.insert(automationRunItems).select(
      this.db
        .select({
          id: sql<number>`NULL`.as('id'),
          runId: sql<number>`(SELECT max(${automationRuns.id}) FROM ${automationRuns})`.as('runId'),
          mediaItemId: mediaItems.id,
          title: mediaIdentity.title,
          year: mediaIdentity.year,
          outcome: sql<ItemOutcome>`'unconfirmed'`.as('outcome'),
        })
        .from(mediaItems)
        .innerJoin(mediaIdentity, eq(mediaItems.mediaIdentityId, mediaIdentity.id))
        .where(inArray(mediaItems.id, mediaItemIds))
    );
  }

  async listRunItems(runId: number, page: PageRequest = {}): Promise<RunItemPage> {
    const rows = await this.db
      .select({
        id: automationRunItems.id,
        mediaItemId: automationRunItems.mediaItemId,
        title: automationRunItems.title,
        year: automationRunItems.year,
        deleted: mediaItems.deleted,
        outcome: automationRunItems.outcome,
      })
      .from(automationRunItems)
      .leftJoin(mediaItems, eq(automationRunItems.mediaItemId, mediaItems.id))
      .where(eq(automationRunItems.runId, runId))
      .orderBy(asc(automationRunItems.title), asc(automationRunItems.id))
      .limit(page.limit ?? DEFAULT_PAGE_SIZE)
      .offset(page.offset ?? 0);
    // A link with no media row left targeted a title Warden no longer holds.
    const data = rows.map((row) => ({ ...row, deleted: row.deleted ?? true }));
    const total = await this.db.$count(automationRunItems, eq(automationRunItems.runId, runId));
    return { data, total };
  }

  async listItemRuns(mediaItemId: number): Promise<AutomationRunDto[]> {
    const rows = await this.db
      .select(RUN_COLUMNS)
      .from(automationRunItems)
      .innerJoin(automationRuns, eq(automationRunItems.runId, automationRuns.id))
      .where(eq(automationRunItems.mediaItemId, mediaItemId))
      .orderBy(desc(automationRuns.ranAt), desc(automationRuns.id));
    return rows.map(rowToDto);
  }
}
