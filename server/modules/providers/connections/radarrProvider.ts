import { MetadataProviderType } from '@server/database/schema';
import {
  type ActuatorTask,
  type MediaActuator,
  type ProviderTypeEntry,
  requireParameter,
} from '../roles';
import { actOnAll, actOnEach, type TaskReport } from '../taskReport';
import type { RadarrMovie, RadarrProfile, RadarrRootFolder, RadarrTag } from './answers/radarr';
import { BaseProviderConnection } from './baseProviderConnection';

/** A command takes only the id field its name reads. Radarr ignores any other field without an error. */
type RadarrCommand =
  | { name: 'MoviesSearch' | 'RefreshMovie' | 'RenameMovie'; movieIds: number[] }
  | { name: 'RescanMovie'; movieId: number }
  | { name: 'RefreshCollections' };

export class RadarrProvider extends BaseProviderConnection implements MediaActuator {
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'Radarr',
    apiKeyRequired: true,
    defaultPort: 7878,
    apiPath: '/api/v3',
    capabilities: { source: 'movie', setupLists: true },
  } as const satisfies ProviderTypeEntry;

  /** One call that needs the key, so a wrong key fails the test. */
  async testConnection(): Promise<void> {
    await this.client.get('system/status', { searchParams: this.apiParams }).json();
  }

  public readonly actuatorType = MetadataProviderType.RADARR;

  private get apiParams() {
    return { apikey: this.provider.apiKey || '' };
  }

  /** The one place a command is sent: Radarr queues it and answers 201 before it runs. */
  private sendCommand(command: RadarrCommand) {
    return this.client.post('command', { searchParams: this.apiParams, json: command }).json();
  }

  public tasks(): ActuatorTask[] {
    return [
      {
        id: 'unmonitorMovie',
        label: 'Unmonitor movie',
        destructive: false,
        affects: 'media',
        run: async (ids) => actOnAll(ids, () => this.unmonitorMovies(ids.map(Number))),
      },
      {
        id: 'triggerSearch',
        label: 'Trigger download search',
        destructive: false,
        run: async (ids) => actOnAll(ids, () => this.triggerMoviesSearch(ids.map(Number))),
      },
      {
        id: 'deleteMovieWithFiles',
        label: 'Delete movie + files',
        destructive: true,
        affects: 'media',
        run: async (ids) => this.deleteMovies(ids.map(Number)),
      },
      {
        id: 'deleteMovieKeepFiles',
        label: 'Delete movie (keep files)',
        destructive: true,
        affects: 'media',
        run: async (ids) => this.deleteMoviesKeepFiles(ids.map(Number)),
      },
      {
        id: 'refreshMovie',
        label: 'Refresh metadata',
        destructive: false,
        run: async (ids) => actOnAll(ids, () => this.refreshMovies(ids.map(Number))),
      },
      {
        id: 'rescanMovie',
        label: 'Rescan folder',
        destructive: false,
        run: async (ids) => this.rescanMovies(ids.map(Number)),
      },
      {
        id: 'renameMovies',
        label: 'Rename files',
        destructive: false,
        affects: 'media',
        run: async (ids) => actOnAll(ids, () => this.renameMovies(ids.map(Number))),
      },
      {
        id: 'refreshCollection',
        label: 'Refresh collection metadata',
        destructive: false,
        run: async (ids) => actOnAll(ids, () => this.refreshCollections()),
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

  public async getMovies(): Promise<RadarrMovie[]> {
    return this.client
      .get('movie', { searchParams: this.apiParams, wholeLibrary: true })
      .json<RadarrMovie[]>();
  }

  public async getProfiles(): Promise<RadarrProfile[]> {
    return this.client
      .get('qualityprofile', { searchParams: this.apiParams })
      .json<RadarrProfile[]>();
  }

  public async getRootFolders(): Promise<RadarrRootFolder[]> {
    return this.client
      .get('rootfolder', { searchParams: this.apiParams })
      .json<RadarrRootFolder[]>();
  }

  public async getTags(): Promise<RadarrTag[]> {
    return this.client.get('tag', { searchParams: this.apiParams }).json<RadarrTag[]>();
  }

  /** Unmonitors the movies in one editor request; nothing is read from Radarr first. */
  public async unmonitorMovies(movieIds: number[]): Promise<void> {
    if (movieIds.length === 0) return;
    await this.client
      .put('movie/editor', {
        searchParams: this.apiParams,
        json: { movieIds, monitored: false },
      })
      .json();
  }

  public async triggerMoviesSearch(movieIds: number[]): Promise<void> {
    if (movieIds.length === 0) return;
    await this.sendCommand({ name: 'MoviesSearch', movieIds });
  }

  public async changeQualityProfile(movieIds: number[], qualityProfileId: number): Promise<void> {
    await this.client
      .put('movie/editor', {
        searchParams: this.apiParams,
        json: { movieIds, qualityProfileId },
      })
      .json();
  }

  public async applyTag(movieIds: number[], tagId: number, mode: 'add' | 'remove'): Promise<void> {
    await this.client
      .put('movie/editor', {
        searchParams: this.apiParams,
        json: { movieIds, tags: [tagId], applyTags: mode },
      })
      .json();
  }

  public async deleteMovies(movieIds: number[]): Promise<TaskReport> {
    return actOnEach(movieIds, (id) =>
      this.client
        .delete(`movie/${id}`, {
          notFoundIsAnswer: true,
          searchParams: { ...this.apiParams, deleteFiles: 'true', addImportExclusion: 'false' },
        })
        .json()
    );
  }

  public async deleteMoviesKeepFiles(movieIds: number[]): Promise<TaskReport> {
    return actOnEach(movieIds, (id) =>
      this.client
        .delete(`movie/${id}`, {
          notFoundIsAnswer: true,
          searchParams: {
            ...this.apiParams,
            deleteFiles: 'false',
            addImportExclusion: 'false',
          },
        })
        .json()
    );
  }

  public async refreshMovies(movieIds: number[]): Promise<void> {
    if (movieIds.length === 0) return;
    await this.sendCommand({ name: 'RefreshMovie', movieIds });
  }

  /** One command per movie: Radarr reads one `movieId`, and without it scans the whole library. */
  public async rescanMovies(movieIds: number[]): Promise<TaskReport> {
    return actOnEach(movieIds, (id) => this.sendCommand({ name: 'RescanMovie', movieId: id }));
  }

  public async renameMovies(movieIds: number[]): Promise<void> {
    if (movieIds.length === 0) return;
    await this.sendCommand({ name: 'RenameMovie', movieIds });
  }

  /** RefreshCollectionsCommand is instance-wide, not per-movie — no `movieIds` in its payload. */
  public async refreshCollections(): Promise<void> {
    await this.sendCommand({ name: 'RefreshCollections' });
  }
}
