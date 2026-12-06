import { scope } from '@contract/scope';
import type { MetadataProviderType } from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { DomainEventBus } from '@server/kernel/eventBus';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { MediaQueryEngine } from '@server/modules/media/mediaQueryEngine';
import { ProviderFactory } from '@server/modules/providers/providerFactory';
import { ProviderSettingsService } from '@server/modules/providers/providerSettingsService';
import { InMemorySchedule } from '@tests/helpers/schedule';

/**
 * The collaborators an `AutomationExecutor` needs beyond the services a test builds itself: a real
 * provider factory and query engine, a fresh event bus, a system task runner that runs nothing,
 * and the scope declaration as shipped.
 * A test spreads this first and overrides whichever collaborator it observes.
 */
export function executorCollaborators() {
  return {
    providerFactory: new ProviderFactory(),
    mediaQueryEngine: new MediaQueryEngine(),
    systemTaskRunner: { run: async (_taskId: string) => 0 },
    eventBus: new DomainEventBus(),
    scope,
  };
}

/**
 * The collaborators an `AutomationService` needs beside its database: the provider settings and a
 * real provider factory over `db`, so a saved task is checked against the instance it names, and
 * the scope declaration as shipped, and an in-memory schedule that starts no timers. A test that
 * defers a task, or observes the schedule, passes its own `scope` or `automationScheduler` after
 * the spread.
 */
export function automationServiceCollaborators(db: DrizzleDb) {
  return {
    providerSettingsService: new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    }),
    providerFactory: new ProviderFactory(),
    scope,
    automationRunService: new AutomationRunService({ db }),
    automationScheduler: new InMemorySchedule(),
    eventBus: new DomainEventBus(),
  };
}

/**
 * The collaborators a `ProviderSettingsService` needs beside its database: a fresh event bus. A
 * test that observes it passes its own after the spread.
 */
export function providerSettingsCollaborators() {
  return { eventBus: new DomainEventBus() };
}

/**
 * A catalog refresh run with nothing to read: no sources, no active media server, a TVmaze lookup
 * that finds nothing and no pause between lookups. A test spreads this first and passes the
 * sources it reads.
 */
export function emptyCatalogRun() {
  return {
    movieSources: [],
    seriesSources: [],
    listSources: [],
    plexSource: undefined,
    jellyfinSource: undefined,
    tvMazeLookup: { lookupByTvdbId: async (_tvdbId: number) => null },
    delay: async (_ms: number) => {},
  };
}
