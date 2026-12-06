import { type SystemJobId, isSystemJobId } from './systemJobs';

export interface CatalogRefreshJobLike {
  runForMovies(): Promise<number>;
  runForSeries(): Promise<number>;
  runForPlex(): Promise<number>;
  runForJellyfin(): Promise<number>;
  runForLists(): Promise<number>;
  /** The providers the run could not refresh, by name. */
  failedProviders(): string[];
}

export interface EnrichmentJobLike {
  run(): Promise<number>;
  /** The fact reporters the run could not read, or whose facts it could not store, by name. */
  failedProviders(): string[];
}

export interface CatalogRefreshJobFactoryLike {
  create(): Promise<CatalogRefreshJobLike>;
}

export interface EnrichmentJobFactoryLike {
  create(): Promise<EnrichmentJobLike>;
}

export interface SystemTaskRunnerDeps {
  catalogRefreshJobFactory: CatalogRefreshJobFactoryLike;
  enrichmentJobFactory: EnrichmentJobFactoryLike;
}

/** Fails a run that could not refresh some providers, naming them. */
function failIfAnyFailed(failed: string[]): void {
  if (failed.length > 0) throw new Error(`Could not refresh ${failed.join(', ')}`);
}

/** Runs the work of a declared system job, found by its task id. */
export class SystemTaskRunner {
  private readonly work: Record<SystemJobId, () => Promise<number>>;

  constructor({ catalogRefreshJobFactory, enrichmentJobFactory }: SystemTaskRunnerDeps) {
    this.work = {
      'system:identity-resolution': async () => {
        const job = await catalogRefreshJobFactory.create();
        const movies = await job.runForMovies();
        const series = await job.runForSeries();
        const plex = await job.runForPlex();
        const jellyfin = await job.runForJellyfin();
        await job.runForLists();
        failIfAnyFailed(job.failedProviders());
        return movies + series + plex + jellyfin;
      },
      'system:enrichment': async () => {
        const job = await enrichmentJobFactory.create();
        const count = await job.run();
        failIfAnyFailed(job.failedProviders());
        return count;
      },
    };
  }

  /** The task id is a stored string, so an id no system job declares is refused here. */
  async run(taskId: string): Promise<number> {
    if (!isSystemJobId(taskId)) throw new Error(`Task "${taskId}" is not yet implemented`);
    return this.work[taskId]();
  }
}
