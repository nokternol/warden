import type {
  AutomationMatch,
  AutomationMatches,
  AutomationReadiness,
} from '@contract/automations';
import { freshnessOf, type RefreshRecord } from '@contract/media';
import { instanceName, type ReadinessFinding } from '@contract/readiness';
import {
  type AutomationRunStatus,
  type ContentType,
  DataTypes,
  type ItemOutcome,
  type LeftOut,
  type RunTask,
} from '@contract/schemas';
import type { Scope } from '@contract/scope';
import type { MetadataProvider, MetadataProviderType } from '../../database/schema';
import type { DomainEventBus } from '../../kernel/eventBus';
import { getChildLogger } from '../../kernel/logger';
import type {
  FilterReadiness,
  LeftOutTitle,
  Library,
  LibraryCache,
  LibraryCopy,
  ReporterReliability,
} from '../media';
import {
  actuatorIdOf,
  findingsFor,
  getRule,
  isAddressedActuator,
  type MediaQueryEngine,
  needsFix,
  reporterReliability,
} from '../media';
import type { MediaQueryRecord, MediaQueryService } from '../mediaQueries';
import {
  type ActuatorTargetId,
  type ActuatorTask,
  ADDRESS_COLUMN_BY_TYPE,
  type IProviderFactory,
  isMediaSourceType,
  mediaServerOfColumn,
  offeredTasks,
  type ProviderSettingsService,
  providerTypeLabel,
  runnableTask,
  SOURCE_OWNER,
  type TargetResult,
  type TaskReport,
} from '../providers';
import type { AutomationRunService, RunTargets } from './automationRunService';
import type { AutomationQueryDto, AutomationService } from './automationService';

const log = getChildLogger('AutomationExecutor');

export interface SystemTaskRunnerLike {
  /** `copyChanged` is told each time the library copy changed while the task still runs. */
  run(taskId: string, copyChanged: () => void): Promise<number>;
}

interface ExecutorDeps {
  automationService: AutomationService;
  automationRunService: AutomationRunService;
  providerSettingsService: ProviderSettingsService;
  mediaQueryService: MediaQueryService;
  filterReadiness: Pick<FilterReadiness, 'readInputs'>;
  providerFactory: IProviderFactory;
  mediaQueryEngine: MediaQueryEngine;
  /** The library copy every plan reads. */
  libraryCache: Pick<LibraryCache, 'contentOf'>;
  systemTaskRunner: SystemTaskRunnerLike;
  eventBus: DomainEventBus;
  /** The scope declaration a run's task is checked against. */
  scope: Scope;
}

/**
 * What started a run. Both triggers decide the same way whether a run acts; a Run Now always
 * records its skip, where a scheduled one records it once while its reason is unchanged.
 */
export type RunTrigger = { trigger: 'schedule' } | { trigger: 'runNow' };

/** One query an automation targets with, by id and role. */
type TargetingQuery = Pick<AutomationQueryDto, 'queryId' | 'role'>;

/** A targeting query with its saved record, loaded once for everything a run decides. */
type LoadedQuery = TargetingQuery & { record: MediaQueryRecord };

/** What a user run acts on: the task, its target items, and their actuator ids. */
interface RunPlan {
  task: ActuatorTask;
  targets: RunTargets;
  /** Each target's title, named as its run item will record it. */
  titles: AutomationMatch[];
  actuatorIds: Parameters<ActuatorTask['run']>[0];
  /** Each targeted title with the id the actuator addresses it by. */
  titleActuators: TitleActuator[];
  /**
   * What the actuator could act on, and what it acts on: its own copies for a catalog-owning
   * actuator, the titles linked to its media server for any other.
   */
  poolSize: number;
  matchedCount: number;
  /** Each refresh a destructive run depends on that failed or never ran, as a reason not to act. */
  unrefreshed: string[];
  /** The refresh records of the copy the plan was made from. */
  records: RefreshRecord[];
  /** The titles the acting service could reach that the run leaves out; absent when none. */
  leftOut?: LeftOut;
}

/** One targeted title and the id the actuator addresses it by. */
interface TitleActuator {
  mediaItemId: number;
  actuatorId: ActuatorTargetId;
}

/** What a task reported for one targeted title. */
interface TitleResult {
  mediaItemId: number;
  outcome: ItemOutcome;
  reason?: string;
}

/**
 * Each title's outcome from the task's report, read by the id the title is addressed by. A title
 * whose id the report does not hold is not confirmed.
 */
function titleResults(titles: TitleActuator[], report: TaskReport): TitleResult[] {
  return titles.map(({ mediaItemId, actuatorId }) => {
    const result: TargetResult | undefined = report.get(actuatorId);
    if (result === undefined) return { mediaItemId, outcome: 'unconfirmed' };
    return { mediaItemId, ...result };
  });
}

/**
 * The run's status and error from its titles' outcomes: an error names how many titles were not
 * done and how many not confirmed, then each reason once.
 */
function summarize(results: TitleResult[]): { status: 'success' | 'error'; error?: string } {
  const open = results.filter((r) => r.outcome !== 'done');
  if (open.length === 0) return { status: 'success' };
  const total = results.length;
  const notDone = open.filter((r) => r.outcome === 'notDone').length;
  const notConfirmed = open.length - notDone;
  const counts = [
    ...(notDone > 0 ? [`${notDone} of ${total} not done`] : []),
    ...(notConfirmed > 0 ? [`${notConfirmed} of ${total} not confirmed`] : []),
  ].join(', ');
  const reasons = [...new Set(open.flatMap((r) => (r.reason === undefined ? [] : [r.reason])))];
  return {
    status: 'error',
    error: reasons.length > 0 ? `${counts}: ${reasons.join('; ')}` : counts,
  };
}

/** Below this many titles a destructive run is never a large share. */
const LARGE_SHARE_MIN_TITLES = 20;

/**
 * The count and fact labels of the titles a run leaves out, or undefined when it leaves none out.
 * Each fact is named once, by its rule's label, in the order the titles name them.
 */
function leftOutOf(titles: LeftOutTitle[], contentType: ContentType): LeftOut | undefined {
  if (titles.length === 0) return undefined;
  const labels = [...new Set(titles.flatMap((title) => title.unknown))].map(
    (key) => getRule(key, contentType)?.label ?? key
  );
  const [first, ...rest] = labels;
  return { count: titles.length, facts: [first, ...rest] };
}

/**
 * Whether a destructive run would act on a large share of what its actuator can act on: at least
 * 20 titles and more than half. It answers what the share is of, for the owner to review; it never
 * stops a run, since how much a run affects is the owner's decision.
 */
export function largeShare({
  task,
  matchedCount,
  poolSize,
}: Pick<RunPlan, 'task' | 'matchedCount' | 'poolSize'>): { of: number } | undefined {
  if (!task.destructive || matchedCount < LARGE_SHARE_MIN_TITLES) return undefined;
  if (matchedCount * 2 <= poolSize) return undefined;
  return { of: poolSize };
}

/** How many matches a page holds when the caller names no size. */
const MATCHES_PAGE_SIZE = 100;

/**
 * Orders matches as a run's items are listed (`listRunItems`): by title as SQLite compares text,
 * an untitled one first, then by copy, so the list reads the same before and after the run.
 */
function byTitleAsRunItems(a: AutomationMatch, b: AutomationMatch): number {
  if (a.title !== b.title) {
    if (a.title === null) return -1;
    if (b.title === null) return 1;
    return a.title < b.title ? -1 : 1;
  }
  return a.mediaItemId - b.mediaItemId;
}

/** A provider's data of one kind that a destructive run depends on. */
interface Dependency {
  providerId: number;
  kind: 'catalog' | 'links' | 'facts';
}

/**
 * A reported fact a destructive run's queries filter on, and whether each of its active reporters
 * can be relied on (`reporterReliability`).
 */
interface FactDependency {
  label: string;
  reporters: ReporterReliability[];
}

/** What a destructive run depends on: providers it needs every one of, and facts it needs once. */
interface Dependencies {
  required: Dependency[];
  facts: FactDependency[];
}

const KIND_NOUN: Record<Dependency['kind'], string> = {
  catalog: 'catalog',
  links: 'links',
  facts: 'facts',
};

/** Why one provider's data of one kind cannot be relied on; undefined when it can. */
function unrefreshed(library: Library, { providerId, kind }: Dependency): string | undefined {
  const name = library.providers.find((p) => p.id === providerId)?.name ?? `Provider ${providerId}`;
  const record = library.records.find((r) => r.providerId === providerId && r.kind === kind);
  if (record?.failedAt != null) {
    return `${name}'s ${KIND_NOUN[kind]} refresh failed (${record.error ?? 'no answer'})`;
  }
  if (record?.refreshedAt == null) return `${name}'s ${KIND_NOUN[kind]} has not refreshed yet`;
  return undefined;
}

/**
 * Why a destructive run must not act on the copy (north-star belief 7), one line per reason; empty
 * for a non-destructive task. A provider the run needs that failed its latest refresh, or was never
 * read, stops it. A fact its queries filter on stops it only when none of the fact's active
 * suppliers has a good refresh: a fact another connected service still supplies does not depend on
 * the one that failed.
 */
function unrefreshedDependencies(
  library: Library,
  task: Pick<ActuatorTask, 'destructive'>,
  { required, facts }: Dependencies
): string[] {
  if (!task.destructive) return [];
  const seen = new Set<string>();
  const missing = required.flatMap((dependency) => {
    const key = `${dependency.providerId}:${dependency.kind}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const reason = unrefreshed(library, dependency);
    return reason ? [`Not run: ${reason}`] : [];
  });
  const unsupplied = facts.flatMap(({ label, reporters }) => {
    if (reporters.length === 0) return [];
    const reasons = reporters.map(({ unrefreshed: dependency }) =>
      dependency ? unrefreshed(library, dependency) : undefined
    );
    if (reasons.some((r) => r === undefined)) return [];
    return [`Not run: no provider supplying ${label} has refreshed (${reasons.join('; ')})`];
  });
  return [...missing, ...unsupplied];
}

/** The content type an automation's queries select; every query of one automation shares it. */
function contentTypeOf(queries: LoadedQuery[]): ContentType {
  return queries[0]?.record.contentType ?? 'movie';
}

// ─── Executor ─────────────────────────────────────────────────────────────────

export class AutomationExecutor {
  private readonly automationService: AutomationService;
  private readonly automationRunService: AutomationRunService;
  private readonly providerSettingsService: ProviderSettingsService;
  private readonly mediaQueryService: MediaQueryService;
  private readonly providerFactory: IProviderFactory;
  private readonly mediaQueryEngine: MediaQueryEngine;
  private readonly filterReadiness: Pick<FilterReadiness, 'readInputs'>;
  private readonly libraryCache: Pick<LibraryCache, 'contentOf'>;
  private readonly systemTaskRunner: SystemTaskRunnerLike;
  private readonly eventBus: DomainEventBus;
  private readonly scope: Scope;
  private readonly inFlight = new Set<number>();
  private readonly providerTurns = new Map<number, Promise<void>>();

  constructor(deps: ExecutorDeps) {
    this.automationService = deps.automationService;
    this.automationRunService = deps.automationRunService;
    this.providerSettingsService = deps.providerSettingsService;
    this.mediaQueryService = deps.mediaQueryService;
    this.providerFactory = deps.providerFactory;
    this.mediaQueryEngine = deps.mediaQueryEngine;
    this.filterReadiness = deps.filterReadiness;
    this.libraryCache = deps.libraryCache;
    this.systemTaskRunner = deps.systemTaskRunner;
    this.eventBus = deps.eventBus;
    this.scope = deps.scope;
  }

  async execute(
    automationId: number,
    started: RunTrigger = { trigger: 'schedule' }
  ): Promise<void> {
    if (this.inFlight.has(automationId)) return;
    this.inFlight.add(automationId);

    let itemCount = 0;
    let kind: 'user' | 'system' = 'user';
    let taskId = '';
    let targets: RunTargets | undefined;
    let runId: number | undefined;
    let task: RunTask | undefined;

    try {
      const automation = await this.automationService.getById(automationId);
      kind = automation.kind;
      taskId = automation.taskId;

      this.eventBus.emit('run:started', {
        automationId,
        kind,
        taskId: automation.taskId,
        startedAt: new Date(),
      });

      if (automation.kind === 'system') {
        const copyChanged = () => this.eventBus.emit('media:changed', {});
        try {
          itemCount = await this.systemTaskRunner.run(automation.taskId, copyChanged);
        } finally {
          // A refresh job rewrites the library copy whether it succeeds or fails partway.
          copyChanged();
        }
        await this.recordResult(automationId, taskId, { itemCount, status: 'success', kind });

        log.info('System automation executed', {
          automationId,
          taskId: automation.taskId,
          itemCount,
        });
        return;
      }

      if (!automation.provider) {
        throw new Error(`Automation ${automationId} has no provider — cannot execute`);
      }

      const automationQueries = automation.queries ?? [];

      if (!automationQueries.length) {
        throw new Error(`Automation ${automationId} has no queries — cannot execute`);
      }

      // Runs through one provider take turns, so each plans against what the last one changed.
      await this.takeProviderTurn(automation.provider.id, async () => {
        // The wait may be long: what runs is the automation as it stands when its turn comes.
        const current = await this.automationService.getById(automationId);
        if (automation.status === 'active' && current.status !== 'active') return;
        const providerSettings = await this.providerSettingsService.findById(
          automation.provider!.id
        );
        const provider = this.providerFactory.create(providerSettings, log);
        task = this.taskOf(provider, providerSettings, current.taskId);
        const queries = await this.loadQueries(current.queries ?? []);
        const problems = await this.blockingProblems(providerSettings, queries);
        if (problems.length > 0) {
          const reason = problems.join('; ');
          // A blocked schedule keeps ticking to re-check; one skip says why until that changes.
          // A Run Now always records its outcome, so the user pressing it sees one.
          if (
            started.trigger === 'runNow' ||
            !(await this.lastRunSkippedFor(automationId, reason))
          ) {
            const contentType = contentTypeOf(queries);
            const { records } = await this.libraryCache.contentOf(contentType);
            await this.recordSkip(automationId, taskId, task, reason, {
              contentType,
              mediaItemIds: [],
              freshness: freshnessOf(records),
            });
          }
          return;
        }
        const plan = await this.planRun(current.taskId, providerSettings, provider, queries);
        targets = plan.targets;
        itemCount = targets.mediaItemIds.length;
        if (plan.unrefreshed.length > 0) {
          await this.recordSkip(automationId, taskId, task, plan.unrefreshed.join('; '), {
            contentType: targets.contentType,
            mediaItemIds: [],
            freshness: targets.freshness,
          });
          return;
        }
        const run = await this.automationRunService.beginRun({
          automationId,
          kind,
          task,
          targets,
        });
        runId = run.id;
        const report = await plan.task.run(plan.actuatorIds, current.taskParameter);
        const results = titleResults(plan.titleActuators, report);
        const { status, error } = summarize(results);
        await this.recordResult(
          automationId,
          taskId,
          {
            itemCount,
            status,
            error,
            kind,
            targets,
            outcomes: new Map(results.map((r) => [r.mediaItemId, r.outcome])),
          },
          runId
        );
      });

      log.info('Automation executed', { automationId, taskId: automation.taskId, itemCount });
    } catch (err) {
      log.error('Automation execution failed', { automationId, err });
      await this.recordResult(
        automationId,
        taskId,
        {
          itemCount,
          status: 'error',
          error: err instanceof Error ? err.message : 'Unknown error',
          kind,
          task,
          targets,
        },
        runId
      );
    } finally {
      this.inFlight.delete(automationId);
    }
  }

  /** Whether a run of this automation is underway, which a further trigger would not start. */
  isRunning(automationId: number): boolean {
    return this.inFlight.has(automationId);
  }

  /** Whether a run of any automation acting in the provider is underway. */
  async isRunningIn(providerId: number): Promise<boolean> {
    const actingIn = await this.automationService.actingIn(providerId);
    return actingIn.some((id) => this.isRunning(id));
  }

  private async takeProviderTurn(providerId: number, work: () => Promise<void>): Promise<void> {
    const previous = this.providerTurns.get(providerId) ?? Promise.resolve();
    const turn = previous.then(work, work);
    this.providerTurns.set(
      providerId,
      turn.catch(() => {})
    );
    await turn;
  }

  /**
   * Records that a user automation was not run, and why, with how current the library copy it was
   * judged on was. `targets` names no copies: a skipped run acted on none.
   */
  private async recordSkip(
    automationId: number,
    taskId: string,
    task: RunTask | undefined,
    reason: string,
    targets: RunTargets
  ): Promise<void> {
    log.warn('Automation skipped as invalid', { automationId, reason });
    await this.recordResult(automationId, taskId, {
      itemCount: 0,
      status: 'skipped',
      error: reason,
      kind: 'user',
      task,
      targets,
    });
  }

  /**
   * What a user run does and where, by name: the task's label as its provider declares it (its id
   * when the provider no longer declares it) and the provider's name.
   */
  private taskOf(provider: object, providerSettings: MetadataProvider, taskId: string): RunTask {
    const declared = offeredTasks(provider, providerSettings, this.scope);
    const label = declared.find((t) => t.id === taskId)?.label ?? taskId;
    return { label, provider: providerSettings.name };
  }

  private async lastRunSkippedFor(automationId: number, reason: string): Promise<boolean> {
    const [latest] = await this.automationRunService.listRuns({ automationId, limit: 1 });
    return latest?.status === 'skipped' && latest.error === reason;
  }

  private loadQueries(automationQueries: TargetingQuery[]): Promise<LoadedQuery[]> {
    return Promise.all(
      automationQueries.map(async (query) => ({
        ...query,
        record: await this.mediaQueryService.getById(query.queryId),
      }))
    );
  }

  /** Why a user automation's run will not act, one line per problem; empty when it can. */
  private async blockingProblems(
    automationProvider: MetadataProvider,
    automationQueries: LoadedQuery[]
  ): Promise<string[]> {
    const { needsFix, problems } = await this.judge(automationProvider, automationQueries);
    return [...problems, ...needsFix.map((f) => f.message)];
  }

  /** The automation's own problems and the filter findings that need a fix. */
  private async judge(
    automationProvider: MetadataProvider,
    automationQueries: LoadedQuery[]
  ): Promise<{ needsFix: ReadinessFinding[]; problems: string[] }> {
    const problems: string[] = [];
    if (!automationProvider.isActive) {
      problems.push(
        `${instanceName({ id: automationProvider.id, typeLabel: providerTypeLabel(automationProvider.type) })}, this automation's provider, is not an active provider`
      );
    }
    const inputs = await this.filterReadiness.readInputs();
    const findings = automationQueries.flatMap(({ queryId, record }) =>
      findingsFor(inputs, { queryId, contentType: record.contentType, filters: record.filters })
    );
    return { needsFix: needsFix(findings), problems };
  }

  /**
   * The automation's check: why a run will not act, if it won't, how many items it would act on,
   * and whether that is a large share to flag for review, before anything runs. The findings are answered even when counting the targets fails. The count comes from the library copy as the
   * cache holds it, the same copy a run acts on.
   */
  async readiness(automationId: number): Promise<AutomationReadiness> {
    const { providerSettings, queries, plan } = await this.loadSaved(automationId);
    const { needsFix, problems } = await this.judge(providerSettings, queries);
    const counted = await plan().then(
      (plan) => {
        // A run skipped after planning says why here too, so the check gives every reason.
        problems.push(...plan.unrefreshed);
        return {
          count: plan.matchedCount,
          largeShare: largeShare(plan),
          records: plan.records,
          leftOut: plan.leftOut,
        };
      },
      async (err: unknown) => ({
        count: null,
        countError: err instanceof Error ? err.message : 'Unknown error',
        records: (await this.libraryCache.contentOf(contentTypeOf(queries))).records,
      })
    );
    return {
      needsFix,
      problems,
      contentType: contentTypeOf(queries),
      ...counted,
    };
  }

  /**
   * What a saved automation would act on now: the titles its run would target, planned by
   * `planRun` from the library copy as the cache holds it, without running the task. A plan that
   * cannot be made throws, as the check's count fails.
   */
  async matches(
    automationId: number,
    { limit = MATCHES_PAGE_SIZE, offset = 0 }: { limit?: number; offset?: number }
  ): Promise<AutomationMatches> {
    const plan = await (await this.loadSaved(automationId)).plan();
    const inOrder = [...plan.titles].sort(byTitleAsRunItems);
    return {
      data: inOrder.slice(offset, offset + limit),
      total: plan.matchedCount,
      records: plan.records,
    };
  }

  /**
   * A saved automation's provider and queries, loaded once, and its plan on the copy as it stands,
   * made when asked: the check answers its findings even when planning fails.
   */
  private async loadSaved(automationId: number) {
    const automation = await this.automationService.getById(automationId);
    if (!automation.provider) {
      throw new Error(`Automation ${automationId} has no provider`);
    }
    const providerSettings = await this.providerSettingsService.findById(automation.provider.id);
    const queries = await this.loadQueries(automation.queries ?? []);
    return {
      providerSettings,
      queries,
      plan: () =>
        this.planRun(
          automation.taskId,
          providerSettings,
          this.providerFactory.create(providerSettings, log),
          queries
        ),
    };
  }

  /**
   * Decides what a user run acts on, from the library copy: the enabled task, the titles the
   * automation's included and excluded queries select (one evaluation over every active
   * instance's copies), and what of those titles the actuator acts on, in its own id space.
   * Running the task is the caller's step, so the targets are known even if the task fails.
   */
  private async planRun(
    taskId: string,
    providerSettings: MetadataProvider,
    provider: object,
    automationQueries: LoadedQuery[]
  ): Promise<RunPlan> {
    const contentType = automationQueries[0].record.contentType;

    const task = runnableTask(provider, providerSettings, this.scope, taskId);

    const { library, copies, records } = await this.libraryCache.contentOf(contentType);
    const unrefreshed = unrefreshedDependencies(
      library,
      task,
      this.dependencies(library, providerSettings, contentType, automationQueries)
    );

    const filtersOf = (role: TargetingQuery['role']) =>
      automationQueries.filter((q) => q.role === role).map((q) => q.record.filters);
    const conditions = {
      contentType,
      include: filtersOf('include'),
      exclude: filtersOf('exclude'),
    };
    const selected = this.mediaQueryEngine.select(copies, conditions);
    const freshness = freshnessOf(records);
    const reaches = isMediaSourceType(providerSettings.type)
      ? (copy: LibraryCopy) => copy.providerId === providerSettings.id
      : (copy: LibraryCopy) => actuatorIdOf(copy, providerSettings.type) !== undefined;
    const reachable = this.mediaQueryEngine
      .leftOut(copies, conditions)
      .filter((title) => title.copies.some(reaches));
    const leftOut = leftOutOf(reachable, contentType);
    const planOf = (
      targets: LibraryCopy[],
      actuatorIds: RunPlan['actuatorIds'],
      titleActuators: TitleActuator[],
      poolSize: number,
      matchedCount: number
    ): RunPlan => ({
      task,
      targets: {
        contentType,
        mediaItemIds: targets.map((c) => c.mediaItemId),
        freshness,
        leftOut,
      },
      titles: targets.map((c) => ({ mediaItemId: c.mediaItemId, ...c.identity })),
      actuatorIds,
      titleActuators,
      poolSize,
      matchedCount,
      unrefreshed,
      records,
      leftOut,
    });

    if (isMediaSourceType(providerSettings.type)) {
      // Catalog-owning actuator: it acts on its own copies of the selected titles, whichever
      // instance's copy met the conditions, and their native ids feed the task directly.
      const isOwn = (copy: LibraryCopy) => copy.providerId === providerSettings.id;
      const own = copies.filter(isOwn);
      const targets = selected.flatMap((title) => title.copies.filter(isOwn));
      return planOf(
        targets,
        targets.map((c) => c.record.id),
        targets.map((c) => ({ mediaItemId: c.mediaItemId, actuatorId: c.record.id })),
        own.length,
        targets.length
      );
    }

    // Non-source actuator: it owns no catalog, so it acts on every id the selected titles are
    // linked to in its media server, as the catalog refresh linked them. A title not linked drops
    // out: the task never receives an id it cannot address. Each title is recorded once, by its
    // first copy.
    if (!isAddressedActuator(providerSettings.type)) {
      throw new Error(`Provider type "${providerSettings.type}" has no actuator addressing space`);
    }
    const linkedIds = (titleCopies: LibraryCopy[]) => [
      ...new Set(
        titleCopies
          .map((copy) => actuatorIdOf(copy, providerSettings.type))
          .filter((id): id is string => id !== undefined)
      ),
    ];
    const acted = selected.filter((title) => linkedIds(title.copies).length > 0);
    const linkedTitles = new Set(
      copies
        .filter((copy) => actuatorIdOf(copy, providerSettings.type) !== undefined)
        .map((copy) => copy.mediaIdentityId)
    );
    return planOf(
      acted.map((title) => title.copies[0]),
      [...new Set(acted.flatMap((title) => linkedIds(title.copies)))],
      acted.flatMap((title) => {
        // A title's copies share its media server id, so its first copy holds it.
        const actuatorId = actuatorIdOf(title.copies[0], providerSettings.type);
        return actuatorId === undefined
          ? []
          : [{ mediaItemId: title.copies[0].mediaItemId, actuatorId }];
      }),
      linkedTitles.size,
      acted.length
    );
  }

  /**
   * The source catalogs a run on `providerSettings` reads. A catalog-owning actuator acts on its
   * own catalog's copies, any other actuator on every active source instance's copies. A filter
   * whose value names an instance can be met only through that instance's copy, so it reads that
   * instance's catalog; any other filter on a catalog fact may be met through any instance's
   * copy, so it reads every active source instance's catalog. A reported-fact filter adds no
   * catalog dependency.
   */
  private catalogDependencies(
    library: Library,
    providerSettings: MetadataProvider,
    contentType: ContentType,
    queries: LoadedQuery[]
  ): Dependency[] {
    const sourceType = SOURCE_OWNER[contentType];
    const everySource = library.providers.filter((p) => p.type === sourceType).map((p) => p.id);
    const acting = isMediaSourceType(providerSettings.type) ? [providerSettings.id] : everySource;
    const filtered = queries.flatMap(({ record }) =>
      record.filters.flatMap((filter) => {
        if (filter.dataType === DataTypes['instance-ids']) {
          return [...new Set(filter.value.map(({ providerId }) => providerId))];
        }
        return getRule(filter.ruleKey, contentType)?.reads === 'catalog' ? everySource : [];
      })
    );
    return [...acting, ...filtered].map((providerId) => ({
      providerId,
      kind: 'catalog' as const,
    }));
  }

  /**
   * The refreshes a run on `providerSettings` reads. It needs every one of: the source catalogs
   * its actuator and filters read (`catalogDependencies`) and the links of the media server whose
   * ids it addresses. For each rule its queries use it needs one
   * active supplier with refreshed facts (and, for a supplier reached through a media server's
   * links, refreshed links).
   */
  private dependencies(
    library: Library,
    providerSettings: MetadataProvider,
    contentType: ContentType,
    queries: LoadedQuery[]
  ): Dependencies {
    const active = (type: MetadataProviderType) =>
      library.providers.filter((p) => p.type === type).map((p) => p.id);
    const linkProviders = (type: MetadataProviderType): number[] => {
      const server = mediaServerOfColumn(ADDRESS_COLUMN_BY_TYPE[type]);
      return server ? active(server) : [];
    };
    const isSource = isMediaSourceType(providerSettings.type);
    const catalogs = this.catalogDependencies(library, providerSettings, contentType, queries);
    const addressed = isSource
      ? []
      : linkProviders(providerSettings.type).map((providerId) => ({
          providerId,
          kind: 'links' as const,
        }));
    const rules = new Map(
      queries.flatMap(({ record }) =>
        record.filters.flatMap(({ ruleKey }) => {
          const rule = getRule(ruleKey, contentType);
          return rule ? [[rule.key, rule] as const] : [];
        })
      )
    );
    const facts = [...rules.values()]
      .filter((rule) => rule.reads !== 'catalog')
      .map((rule) => ({
        label: rule.label,
        reporters: reporterReliability(library, rule, contentType),
      }));
    return { required: [...catalogs, ...addressed], facts };
  }

  private async recordResult(
    automationId: number,
    taskId: string,
    result: {
      itemCount: number;
      status: Exclude<AutomationRunStatus, 'running'>;
      error?: string;
      kind: 'user' | 'system';
      task?: RunTask;
      targets?: RunTargets;
      /** Each targeted title's outcome, keyed by media item id. */
      outcomes?: ReadonlyMap<number, ItemOutcome>;
    },
    runId?: number
  ): Promise<void> {
    const run =
      runId !== undefined
        ? await this.automationRunService.finishRun(runId, result)
        : await this.automationRunService.createRun({
            automationId,
            status: result.status,
            itemCount: result.itemCount,
            error: result.error,
            kind: result.kind,
            task: result.task,
            targets: result.targets,
          });

    this.eventBus.emit('run:completed', {
      automationId,
      kind: result.kind,
      taskId,
      status: result.status,
      itemCount: result.itemCount,
      error: result.error,
      finishedAt: new Date(),
      runId: run.id,
      ranAt: run.ranAt,
    });
  }
}
