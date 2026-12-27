import { MetadataProviderType } from '@server/database/schema';
import {
  type ActuatorTask,
  type MediaActuator,
  type ProviderTypeEntry,
  requireParameter,
} from '../roles';
import { actOnAll, actOnEach, type TaskReport } from '../taskReport';
import type { SonarrProfile, SonarrRootFolder, SonarrSeries, SonarrTag } from './answers/sonarr';
import { BaseProviderConnection } from './baseProviderConnection';

/** A command takes only the id field its name reads. Sonarr ignores any other field without an error. */
type SonarrCommand =
  | { name: 'SeriesSearch' | 'RescanSeries'; seriesId: number }
  | { name: 'RefreshSeries' | 'RenameSeries'; seriesIds: number[] };

export class SonarrProvider extends BaseProviderConnection implements MediaActuator {
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'Sonarr',
    apiKeyRequired: true,
    defaultPort: 8989,
    apiPath: '/api/v3',
    capabilities: { source: 'series', setupLists: true },
  } as const satisfies ProviderTypeEntry;

  /** One call that needs the key, so a wrong key fails the test. */
  async testConnection(): Promise<void> {
    await this.client.get('system/status', { searchParams: this.apiParams }).json();
  }

  public readonly actuatorType = MetadataProviderType.SONARR;

  private get apiParams() {
    return { apikey: this.provider.apiKey || '' };
  }

  /** The one place a command is sent: Sonarr queues it and answers 201 before it runs. */
  private sendCommand(command: SonarrCommand) {
    return this.client.post('command', { searchParams: this.apiParams, json: command }).json();
  }

  public tasks(): ActuatorTask[] {
    return [
      {
        id: 'unmonitorSeries',
        label: 'Unmonitor series',
        destructive: false,
        affects: 'media',
        run: async (ids) => actOnAll(ids, () => this.unmonitorSeries(ids.map(Number))),
      },
      {
        id: 'triggerSearch',
        label: 'Trigger episode search',
        destructive: false,
        run: async (ids) => this.triggerSeriesSearch(ids.map(Number)),
      },
      {
        id: 'deleteSeriesWithFiles',
        label: 'Delete series + files',
        destructive: true,
        affects: 'media',
        run: async (ids) => this.deleteSeries(ids.map(Number)),
      },
      {
        id: 'deleteSeriesKeepFiles',
        label: 'Delete series (keep files)',
        destructive: true,
        affects: 'media',
        run: async (ids) => this.deleteSeriesKeepFiles(ids.map(Number)),
      },
      {
        id: 'refreshSeries',
        label: 'Refresh metadata',
        destructive: false,
        run: async (ids) => actOnAll(ids, () => this.refreshSeries(ids.map(Number))),
      },
      {
        id: 'rescanSeries',
        label: 'Rescan folder',
        destructive: false,
        run: async (ids) => this.rescanSeries(ids.map(Number)),
      },
      {
        id: 'renameSeries',
        label: 'Rename files',
        destructive: false,
        affects: 'media',
        run: async (ids) => actOnAll(ids, () => this.renameSeries(ids.map(Number))),
      },
      {
        id: 'changeQualityProfile',
        label: 'Change quality profile',
        destructive: false,
        affects: 'media',
        parameter: { type: 'select', label: 'Quality profile', optionsRoute: 'quality-profiles' },
        run: async (ids, parameterValue) => {
          const profile = Number(requireParameter('changeQualityProfile', parameterValue));
          return actOnAll(ids, () => this.changeQualityProfile(ids.map(Number), profile));
        },
      },
      {
        id: 'addTag',
        label: 'Add tag',
        destructive: false,
        affects: 'media',
        parameter: { type: 'select', label: 'Tag', optionsRoute: 'tags' },
        run: async (ids, parameterValue) => {
          const tag = Number(requireParameter('addTag', parameterValue));
          return actOnAll(ids, () => this.applyTag(ids.map(Number), tag, 'add'));
        },
      },
      {
        id: 'removeTag',
        label: 'Remove tag',
        destructive: false,
        affects: 'media',
        parameter: { type: 'select', label: 'Tag', optionsRoute: 'tags' },
        run: async (ids, parameterValue) => {
          const tag = Number(requireParameter('removeTag', parameterValue));
          return actOnAll(ids, () => this.applyTag(ids.map(Number), tag, 'remove'));
        },
      },
    ];
  }

  public async getSeries(): Promise<SonarrSeries[]> {
    return this.client
      .get('series', { searchParams: this.apiParams, wholeLibrary: true })
      .json<SonarrSeries[]>();
  }

  public async getProfiles(): Promise<SonarrProfile[]> {
    return this.client
      .get('qualityprofile', { searchParams: this.apiParams })
      .json<SonarrProfile[]>();
  }

  public async getLanguageProfiles(): Promise<SonarrProfile[]> {
    return this.client
      .get('languageprofile', { searchParams: this.apiParams })
      .json<SonarrProfile[]>();
  }

  public async getRootFolders(): Promise<SonarrRootFolder[]> {
    return this.client
      .get('rootfolder', { searchParams: this.apiParams })
      .json<SonarrRootFolder[]>();
  }

  public async getTags(): Promise<SonarrTag[]> {
    return this.client.get('tag', { searchParams: this.apiParams }).json<SonarrTag[]>();
  }

  /** Unmonitors the series in one editor request; nothing is read from Sonarr first. */
  public async unmonitorSeries(seriesIds: number[]): Promise<void> {
    if (seriesIds.length === 0) return;
    await this.client
      .put('series/editor', {
        searchParams: this.apiParams,
        json: { seriesIds, monitored: false },
      })
      .json();
  }

  public async triggerSeriesSearch(seriesIds: number[]): Promise<TaskReport> {
    return actOnEach(seriesIds, (id) => this.sendCommand({ name: 'SeriesSearch', seriesId: id }));
  }

  public async changeQualityProfile(seriesIds: number[], qualityProfileId: number): Promise<void> {
    await this.client
      .put('series/editor', {
        searchParams: this.apiParams,
        json: { seriesIds, qualityProfileId },
      })
      .json();
  }

  public async applyTag(seriesIds: number[], tagId: number, mode: 'add' | 'remove'): Promise<void> {
    await this.client
      .put('series/editor', {
        searchParams: this.apiParams,
        json: { seriesIds, tags: [tagId], applyTags: mode },
      })
      .json();
  }

  public async deleteSeries(seriesIds: number[]): Promise<TaskReport> {
    return actOnEach(seriesIds, (id) =>
      this.client
        .delete(`series/${id}`, {
          notFoundIsAnswer: true,
          searchParams: {
            ...this.apiParams,
            deleteFiles: 'true',
            addImportListExclusion: 'false',
          },
        })
        .json()
    );
  }

  public async deleteSeriesKeepFiles(seriesIds: number[]): Promise<TaskReport> {
    return actOnEach(seriesIds, (id) =>
      this.client
        .delete(`series/${id}`, {
          notFoundIsAnswer: true,
          searchParams: {
            ...this.apiParams,
            deleteFiles: 'false',
            addImportListExclusion: 'false',
          },
        })
        .json()
    );
  }

  public async refreshSeries(seriesIds: number[]): Promise<void> {
    if (seriesIds.length === 0) return;
    await this.sendCommand({ name: 'RefreshSeries', seriesIds });
  }

  /** One command per series: Sonarr reads one `seriesId`, and without it scans the whole library. */
  public async rescanSeries(seriesIds: number[]): Promise<TaskReport> {
    return actOnEach(seriesIds, (id) => this.sendCommand({ name: 'RescanSeries', seriesId: id }));
  }

  public async renameSeries(seriesIds: number[]): Promise<void> {
    if (seriesIds.length === 0) return;
    await this.sendCommand({ name: 'RenameSeries', seriesIds });
  }
}
