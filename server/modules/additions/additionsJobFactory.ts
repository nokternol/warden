import { MetadataProviderType } from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';
import { getChildLogger } from '../../kernel/logger';
import type { LibraryCache } from '../media';
import type { ProviderFactory, ProviderSettingsService } from '../providers';
import type { AdditionsJobFactoryLike } from '../system';
import { AdditionsJob } from './additionsJob';
import type { AdditionsStore } from './additionsStore';

const log = getChildLogger('AdditionsJobFactory');

export interface AdditionsJobFactoryDeps {
  db: DrizzleDb;
  libraryCache: LibraryCache;
  providerSettingsService: ProviderSettingsService;
  providerFactory: ProviderFactory;
  additionsStore: AdditionsStore;
}

/** Builds an additions run over every active provider whose type declares the title finder role. */
export class AdditionsJobFactory implements AdditionsJobFactoryLike {
  constructor(private readonly deps: AdditionsJobFactoryDeps) {}

  async create(): Promise<AdditionsJob> {
    const { db, libraryCache, providerSettingsService, providerFactory, additionsStore } =
      this.deps;
    const isSameServer = providerSettingsService.watchServers();
    const rows = await providerSettingsService.findActiveByTypes(
      Object.values(MetadataProviderType)
    );
    const library = await libraryCache.read();
    return new AdditionsJob({
      db,
      library,
      store: additionsStore,
      finders: providerFactory.titleFindersOf(rows, log),
      isSameServer,
      // Unix seconds, as the refresh records and found titles keep them.
      now: () => Math.floor(Date.now() / 1000),
    });
  }
}
