import { isSystemJobId, type SystemJobId } from './systemJobs';

/** A refresh that can be attempted again for the providers it could not read. */
interface Attempted {
  /** The providers the run could not refresh, by name. */
  failedProviders(): string[];
  /** Whether another attempt may read a failed provider with nothing changed by the owner. */
  mayRecover(): boolean;
  /** From now on, the job reads only what the last attempt left to recover. */
  beginNextAttempt(): void;
}

export interface CatalogRefreshJobLike extends Attempted {
  runForMovies(): Promise<number>;
  runForSeries(): Promise<number>;
  runForPlex(): Promise<number>;
  runForJellyfin(): Promise<number>;
  runForLists(): Promise<number>;
}

export interface EnrichmentJobLike extends Attempted {
  /** Answers how many titles it covers, the same in every attempt. */
  run(): Promise<number>;
}

export interface CatalogRefreshJobFactoryLike {
  create(): Promise<CatalogRefreshJobLike>;
}

export interface EnrichmentJobFactoryLike {
  create(): Promise<EnrichmentJobLike>;
}

export interface AdditionsJobLike extends Attempted {
  /** Answers how many titles it stored, from the last attempt. */
  run(): Promise<number>;
}

export interface AdditionsJobFactoryLike {
  create(): Promise<AdditionsJobLike>;
}

export interface SystemTaskRunnerDeps {
  catalogRefreshJobFactory: CatalogRefreshJobFactoryLike;
  enrichmentJobFactory: EnrichmentJobFactoryLike;
  additionsJobFactory: AdditionsJobFactoryLike;
}

/** How many times one run reads a provider that fails. */
const ATTEMPTS = 3;

/** The wait before the second attempt; each later wait is twice the last. */
const FIRST_WAIT_MS = 60_000;

/** Waits without keeping the process alive. */
const realPause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms).unref();
  });

/** Runs the work of a declared system job, found by its task id. */
export class SystemTaskRunner {
  private readonly work: Record<SystemJobId, (copyChanged: () => void) => Promise<number>>;

  constructor(
    { catalogRefreshJobFactory, enrichmentJobFactory, additionsJobFactory }: SystemTaskRunnerDeps,
    private readonly pause: (ms: number) => Promise<void> = realPause
  ) {
    this.work = {
      'system:identity-resolution': async (copyChanged) => {
        const job = await catalogRefreshJobFactory.create();
        const refresh = async () => {
          const movies = await job.runForMovies();
          const series = await job.runForSeries();
          const plex = await job.runForPlex();
          const jellyfin = await job.runForJellyfin();
          await job.runForLists();
          return movies + series + plex + jellyfin;
        };
        const counts = await this.attempt(job, refresh, copyChanged);
        return counts.reduce((total, count) => total + count, 0);
      },
      'system:enrichment': async (copyChanged) => {
        const job = await enrichmentJobFactory.create();
        const [count] = await this.attempt(job, () => job.run(), copyChanged);
        return count;
      },
      'system:additions': async (copyChanged) => {
        const job = await additionsJobFactory.create();
        const counts = await this.attempt(job, () => job.run(), copyChanged);
        return counts.at(-1) ?? 0;
      },
    };
  }

  /**
   * Runs one stored task. `copyChanged` is told before each wait, so what was read is used while the
   * run waits for the rest. The task id is a stored string, so an id no system job declares is
   * refused here.
   */
  async run(taskId: string, copyChanged: () => void = () => {}): Promise<number> {
    if (!isSystemJobId(taskId)) throw new Error(`Task "${taskId}" is not yet implemented`);
    return this.work[taskId](copyChanged);
  }

  /**
   * Refreshes, then waits and refreshes again while a failed provider may recover, up to `ATTEMPTS`
   * in all. Fails when some provider still could not be refreshed, naming each. Answers each
   * attempt's count.
   */
  private async attempt(
    job: Attempted,
    refresh: () => Promise<number>,
    copyChanged: () => void
  ): Promise<number[]> {
    const counts = [await refresh()];
    for (let wait = FIRST_WAIT_MS; job.mayRecover() && counts.length < ATTEMPTS; wait *= 2) {
      copyChanged();
      await this.pause(wait);
      job.beginNextAttempt();
      counts.push(await refresh());
    }
    const failed = job.failedProviders();
    if (failed.length > 0) throw new Error(`Could not refresh ${failed.join(', ')}`);
    return counts;
  }
}
