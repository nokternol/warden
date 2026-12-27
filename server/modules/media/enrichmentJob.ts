import { mediaIdentity } from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';
import { yieldToEventLoop } from '../../kernel/yieldToEventLoop';
import type {
  FactReporterInstance,
  ReportedFactKey,
  ReportedFacts,
  SameServer,
} from '../providers';
import {
  failureMessage,
  RefreshAttempts,
  recordRefreshed,
  recordRefreshFailed,
} from '../providers';
import type { EnrichmentQueries } from './enrichment/enrichment.queries';

interface Deps {
  db: DrizzleDb;
  enrichmentQueries: EnrichmentQueries;
  /** Every active fact reporter; an empty list when none is active. */
  reporters: FactReporterInstance[];
  /**
   * Whether a reporter still is the server it was when this run began. Its facts are stored and
   * recorded only while it holds.
   */
  isSameServer: SameServer;
}

/** The facts among `facts` that the reporter declares, with defined, non-null values. */
function declaredFacts(
  facts: Partial<ReportedFacts>,
  reports: readonly ReportedFactKey[]
): Partial<ReportedFacts> {
  return Object.fromEntries(
    reports.flatMap((key) => (facts[key] != null ? [[key, facts[key]]] : []))
  ) as Partial<ReportedFacts>;
}

/** Each id in `column`, with every title that id names (one id may name several). */
function titlesByIdIn(
  identities: readonly (typeof mediaIdentity.$inferSelect)[],
  column: FactReporterInstance['titleIdColumn']
): Map<string | number, number[]> {
  const titlesById = new Map<string | number, number[]>();
  for (const identity of identities) {
    const id = identity[column];
    if (id != null) titlesById.set(id, [...(titlesById.get(id) ?? []), identity.id]);
  }
  return titlesById;
}

/**
 * Enrichment: the scheduled refresh of reported facts. On every run it asks every active reporter
 * about every title it can match, by the title id column its declaration names, and stores each
 * reporter's declared facts as it reported them. One id may name several titles (a movie and a
 * series can share a TMDB id); each gets the answer. A reporter's successful answer replaces
 * everything Warden held from it; a failed answer, or a failure to store it, keeps what Warden
 * held, records the failure and moves on to the next reporter. Precedence
 * between reporters is applied when the library cache loads, not here.
 */
export class EnrichmentJob {
  private readonly attempts = new RefreshAttempts();

  constructor(private deps: Deps) {}

  /** The reporters this run could not read, by name. */
  failedProviders(): string[] {
    return this.attempts.failedProviders();
  }

  /** Whether a failed read may succeed in another attempt. */
  mayRecover(): boolean {
    return this.attempts.mayRecover();
  }

  /** From now on, asks only the reporters the last attempt left to recover. */
  beginNextAttempt(): void {
    this.attempts.beginNext();
  }

  /** Whether the reporter still is the server this run began with; forgets its failure if not. */
  private isSameServer(providerId: number): boolean {
    const same = this.deps.isSameServer(providerId);
    if (!same) this.attempts.forget(providerId);
    return same;
  }

  async run(): Promise<number> {
    const identities = await this.deps.db.select().from(mediaIdentity);

    for (const { providerId, name, provider, titleIdColumn, reports } of this.deps.reporters) {
      if (!this.attempts.isDue(providerId, 'facts') || !this.isSameServer(providerId)) continue;
      const titlesById = titlesByIdIn(identities, titleIdColumn);
      try {
        const answers = await provider.readReportedFacts([...titlesById.keys()]);
        const factsByTitle = new Map<number, Partial<ReportedFacts>>();
        for (const [id, facts] of answers) {
          await yieldToEventLoop();
          const declared = declaredFacts(facts, reports);
          for (const titleId of titlesById.get(id) ?? []) factsByTitle.set(titleId, declared);
        }
        await this.deps.enrichmentQueries.replaceProviderFacts(providerId, factsByTitle, () =>
          this.isSameServer(providerId)
        );
        if (!this.isSameServer(providerId)) continue;
        await recordRefreshed(this.deps.db, providerId, 'facts');
        this.attempts.succeeded(providerId, 'facts');
      } catch (err) {
        if (!this.isSameServer(providerId)) continue;
        this.attempts.failed({ providerId, name }, 'facts', err);
        await recordRefreshFailed(this.deps.db, providerId, 'facts', failureMessage(err));
      }
    }

    return identities.length;
  }
}
