import type { ProviderTypeEntry } from '../roles';
import { BaseProviderConnection } from './baseProviderConnection';

export class TvMazeProvider extends BaseProviderConnection {
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'TVmaze',
    apiKeyRequired: false,
    apiPath: '',
    defaultUrl: 'https://api.tvmaze.com',
    capabilities: {},
  } as const satisfies ProviderTypeEntry;

  /** The public API needs no key, so there is nothing to test. */
  async testConnection(): Promise<void> {}

  /** Resolve a TVmaze show id from a TheTVDB id, or null when TVmaze does not know the series. */
  public async lookupByTvdbId(tvdbId: number): Promise<{ id: number } | null> {
    const show = await this.client
      .get('lookup/shows', { searchParams: { thetvdb: tvdbId }, notFoundIsAnswer: true })
      .json<{ id: number } | null>();
    return show === null ? null : { id: show.id };
  }
}
