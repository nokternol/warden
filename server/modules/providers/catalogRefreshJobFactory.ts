import { MetadataProviderType } from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { getChildLogger } from '@server/kernel/logger';
import type { CatalogRefreshJobFactoryLike } from '@server/modules/system';
import { CatalogRefreshJob } from './catalogRefreshJob';
import { isMediaServerType, isMediaSourceType, keepsSetupLists } from './providerCatalogue';
import type { ProviderFactory } from './providerFactory';
import type { ProviderSettingsService } from './providerSettingsService';

const log = getChildLogger('CatalogRefreshJobFactory');

/** The provider types the catalog refresh reads: each declaring `source`, `mediaServer` or `setupLists`. */
const REFRESHED_TYPES = Object.values(MetadataProviderType).filter(
  (type) => isMediaSourceType(type) || isMediaServerType(type) || keepsSetupLists(type)
);

export interface CatalogRefreshJobFactoryDeps {
  db: DrizzleDb;
  providerSettingsService: ProviderSettingsService;
  providerFactory: ProviderFactory;
}

export class CatalogRefreshJobFactory implements CatalogRefreshJobFactoryLike {
  private readonly db: DrizzleDb;
  private readonly providerSettingsService: ProviderSettingsService;
  private readonly providerFactory: ProviderFactory;

  constructor(deps: CatalogRefreshJobFactoryDeps) {
    this.db = deps.db;
    this.providerSettingsService = deps.providerSettingsService;
    this.providerFactory = deps.providerFactory;
  }

  async create(): Promise<CatalogRefreshJob> {
    const isSameServer = this.providerSettingsService.watchServers();
    const rows = await this.providerSettingsService.findActiveByTypes(REFRESHED_TYPES);
    const movieSources = this.providerFactory.movieSourcesOf(rows, log);
    const seriesSources = this.providerFactory.seriesSourcesOf(rows, log);
    return new CatalogRefreshJob({
      db: this.db,
      movieSources,
      seriesSources,
      listSources: this.providerFactory.setupListSourcesOf(rows, log),
      plexSource: this.providerFactory.plexServerOf(rows, log),
      jellyfinSource: this.providerFactory.jellyfinServerOf(rows, log),
      tvMazeLookup: this.providerFactory.tvMazeLookup(log),
      isSameServer,
    });
  }
}
