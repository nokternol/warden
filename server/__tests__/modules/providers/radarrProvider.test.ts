import { getChildLogger } from '@server/kernel/logger';
import type { ProviderConfig } from '@server/modules/providers/connections/baseProviderConnection';
import { RadarrProvider } from '@server/modules/providers/connections/radarrProvider';
import { radarrCommandQueue } from '@tests/mocks/arrCommands';
import { server } from '@tests/mocks/server';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

const mockLogger = getChildLogger('TestRadarrProvider');

const RADARR_BASE = 'http://localhost:7878/api/v3';

const mockConfig: ProviderConfig = {
  name: 'Test Radarr',
  url: RADARR_BASE,
  apiKey: 'fake-api-key',
  settings: {},
};

afterEach(() => server.resetHandlers());

describe('RadarrProvider', () => {
  const provider = new RadarrProvider(mockConfig, mockLogger);

  it('fetches and parses movies correctly', async () => {
    const movies = await provider.getMovies();
    expect(movies).toHaveLength(1);
    expect(movies[0].title).toBe('The Matrix');
    expect(movies[0].tmdbId).toBe(603);
  });

  it('fetches and parses quality profiles correctly', async () => {
    const profiles = await provider.getProfiles();
    expect(profiles).toHaveLength(2);
    expect(profiles[0].name).toBe('HD-1080p');
  });

  it('fetches and parses root folders correctly', async () => {
    const folders = await provider.getRootFolders();
    expect(folders).toHaveLength(1);
    expect(folders[0].path).toBe('/movies');
  });

  it('fetches and parses tags correctly', async () => {
    const tags = await provider.getTags();
    expect(tags).toHaveLength(2);
    expect(tags[0].label).toBe('action');
  });
});

describe('RadarrProvider — task methods', () => {
  const provider = new RadarrProvider(mockConfig, mockLogger);

  it('triggerMoviesSearch posts MoviesSearch command with given IDs', async () => {
    let commandBody: unknown = null;
    server.use(
      http.post(`${RADARR_BASE}/command`, async ({ request }) => {
        commandBody = await request.json();
        return HttpResponse.json({ id: 99 });
      })
    );

    await provider.triggerMoviesSearch([1, 2, 3]);

    expect(commandBody).toEqual({ name: 'MoviesSearch', movieIds: [1, 2, 3] });
  });

  it('deleteMovies sends DELETE /movie/{id} with deleteFiles=true for each ID', async () => {
    const deleted: Array<{ id: number; deleteFiles: string | null }> = [];
    server.use(
      http.delete(`${RADARR_BASE}/movie/:id`, ({ params, request }) => {
        const url = new URL(request.url);
        deleted.push({ id: Number(params.id), deleteFiles: url.searchParams.get('deleteFiles') });
        return HttpResponse.json({});
      })
    );

    await provider.deleteMovies([4, 5]);

    expect(deleted.map((d) => d.id)).toEqual(expect.arrayContaining([4, 5]));
    expect(deleted.every((d) => d.deleteFiles === 'true')).toBe(true);
  });

  it('deleteMoviesKeepFiles sends DELETE /movie/{id} with deleteFiles=false for each ID', async () => {
    const deleted: Array<{ id: number; deleteFiles: string | null }> = [];
    server.use(
      http.delete(`${RADARR_BASE}/movie/:id`, ({ params, request }) => {
        const url = new URL(request.url);
        deleted.push({ id: Number(params.id), deleteFiles: url.searchParams.get('deleteFiles') });
        return HttpResponse.json({});
      })
    );

    await provider.deleteMoviesKeepFiles([6, 7]);

    expect(deleted.map((d) => d.id)).toEqual(expect.arrayContaining([6, 7]));
    expect(deleted.every((d) => d.deleteFiles === 'false')).toBe(true);
  });

  it('refreshMovies posts RefreshMovie command with given IDs', async () => {
    let commandBody: unknown = null;
    server.use(
      http.post(`${RADARR_BASE}/command`, async ({ request }) => {
        commandBody = await request.json();
        return HttpResponse.json({ id: 1 });
      })
    );

    await provider.refreshMovies([1, 2]);

    expect(commandBody).toEqual({ name: 'RefreshMovie', movieIds: [1, 2] });
  });

  it('renameMovies posts RenameMovies command with given IDs', async () => {
    let commandBody: unknown = null;
    server.use(
      http.post(`${RADARR_BASE}/command`, async ({ request }) => {
        commandBody = await request.json();
        return HttpResponse.json({ id: 1 });
      })
    );

    await provider.renameMovies([4, 5]);

    expect(commandBody).toEqual({ name: 'RenameMovies', movieIds: [4, 5] });
  });

  it('refreshCollections posts RefreshCollections command with no item scope', async () => {
    let commandBody: unknown = null;
    server.use(
      http.post(`${RADARR_BASE}/command`, async ({ request }) => {
        commandBody = await request.json();
        return HttpResponse.json({ id: 1 });
      })
    );

    await provider.refreshCollections();

    expect(commandBody).toEqual({ name: 'RefreshCollections' });
  });

  it('unmonitorMovies sends one editor request with monitored:false, reading no library', async () => {
    const editorBodies: unknown[] = [];
    let libraryReads = 0;
    server.use(
      http.get(`${RADARR_BASE}/movie`, () => {
        libraryReads++;
        return HttpResponse.json([]);
      }),
      http.put(`${RADARR_BASE}/movie/editor`, async ({ request }) => {
        editorBodies.push(await request.json());
        return HttpResponse.json([]);
      })
    );

    await provider.unmonitorMovies([1, 2]);

    expect(editorBodies).toEqual([{ movieIds: [1, 2], monitored: false }]);
    expect(libraryReads).toBe(0);
  });
});

describe('RadarrProvider — parameterized tasks', () => {
  const provider = new RadarrProvider(mockConfig, mockLogger);
  const task = (id: string) => provider.tasks().find((t) => t.id === id)!;

  function stubEditor() {
    const bodies: unknown[] = [];
    server.use(
      http.put(`${RADARR_BASE}/movie/editor`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json([]);
      })
    );
    return bodies;
  }

  it('declares parameters on changeQualityProfile, addTag, removeTag', () => {
    expect(task('changeQualityProfile').parameter).toEqual({
      type: 'select',
      label: 'Quality profile',
      optionsRoute: 'quality-profiles',
    });
    expect(task('addTag').parameter).toEqual({
      type: 'select',
      label: 'Tag',
      optionsRoute: 'tags',
    });
    expect(task('removeTag').parameter).toEqual({
      type: 'select',
      label: 'Tag',
      optionsRoute: 'tags',
    });
  });

  it('changeQualityProfile bulk-edits the movies to the given profile', async () => {
    const bodies = stubEditor();

    await task('changeQualityProfile').run([1, 2], '7');

    expect(bodies).toEqual([{ movieIds: [1, 2], qualityProfileId: 7 }]);
  });

  it('addTag applies the tag to the movies', async () => {
    const bodies = stubEditor();

    await task('addTag').run([3], '11');

    expect(bodies).toEqual([{ movieIds: [3], tags: [11], applyTags: 'add' }]);
  });

  it('removeTag removes the tag from the movies', async () => {
    const bodies = stubEditor();

    await task('removeTag').run([3, 4], '11');

    expect(bodies).toEqual([{ movieIds: [3, 4], tags: [11], applyTags: 'remove' }]);
  });

  it('each parameterized task rejects without its value', async () => {
    for (const id of ['changeQualityProfile', 'addTag', 'removeTag']) {
      await expect(task(id).run([1])).rejects.toThrow(/requires a parameter/i);
    }
  });
});

describe('RadarrProvider — deleting a movie already gone', () => {
  const provider = new RadarrProvider(mockConfig, mockLogger);

  it('counts a delete answered 404 as done, with or without files', async () => {
    server.use(
      http.delete(`${RADARR_BASE}/movie/:id`, () => new HttpResponse(null, { status: 404 }))
    );

    await expect(provider.deleteMovies([4])).resolves.toEqual(new Map([[4, { outcome: 'done' }]]));
    await expect(provider.deleteMoviesKeepFiles([4])).resolves.toEqual(
      new Map([[4, { outcome: 'done' }]])
    );
  });
});

describe('RadarrProvider — each task reports its outcome through tasks()', () => {
  const provider = new RadarrProvider(mockConfig, mockLogger);
  const task = (id: string) => provider.tasks().find((t) => t.id === id)!;

  it.each(['deleteMovieWithFiles', 'deleteMovieKeepFiles'])(
    '%s reports each title by its own answer',
    async (id) => {
      server.use(
        http.delete(`${RADARR_BASE}/movie/:id`, ({ params }) => {
          if (params.id === '2') return HttpResponse.json({}, { status: 400 });
          if (params.id === '3') {
            return new HttpResponse('<html>sign in</html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html' },
            });
          }
          return HttpResponse.json({});
        })
      );

      expect(await task(id).run([1, 2, 3])).toEqual(
        new Map([
          [1, { outcome: 'done' }],
          [2, { outcome: 'notDone', reason: 'Test Radarr answered with an error (400)' }],
          [
            3,
            {
              outcome: 'unconfirmed',
              reason: "Test Radarr answered with something that isn't its API",
            },
          ],
        ])
      );
    }
  );

  it('rescanMovie rescans each chosen movie and no other', async () => {
    const queue = radarrCommandQueue([1, 2, 3]);
    server.use(queue.handler);

    expect(await task('rescanMovie').run([1, 3])).toEqual(
      new Map([
        [1, { outcome: 'done' }],
        [3, { outcome: 'done' }],
      ])
    );
    expect(queue.accepted).toHaveLength(2);
    expect(queue.accepted).toEqual(
      expect.arrayContaining([
        { command: 'RescanMovie', titles: [1] },
        { command: 'RescanMovie', titles: [3] },
      ])
    );
  });

  it('rescanMovie reports each movie by its own answer', async () => {
    server.use(
      http.post(`${RADARR_BASE}/command`, async ({ request }) => {
        const { movieId } = z.object({ movieId: z.number().nullish() }).parse(await request.json());
        if (movieId === 2) return HttpResponse.json({}, { status: 400 });
        if (movieId === 3) {
          return new HttpResponse('<html>sign in</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        return HttpResponse.json({});
      })
    );

    expect(await task('rescanMovie').run([1, 2, 3])).toEqual(
      new Map([
        [1, { outcome: 'done' }],
        [2, { outcome: 'notDone', reason: 'Test Radarr answered with an error (400)' }],
        [
          3,
          {
            outcome: 'unconfirmed',
            reason: "Test Radarr answered with something that isn't its API",
          },
        ],
      ])
    );
  });

  it.each(['unmonitorMovie', 'triggerSearch', 'refreshMovie', 'renameMovies', 'refreshCollection'])(
    '%s reports the one answer for every title',
    async (id) => {
      server.use(http.all(`${RADARR_BASE}/*`, () => HttpResponse.json({})));
      expect(await task(id).run([1, 2])).toEqual(
        new Map([
          [1, { outcome: 'done' }],
          [2, { outcome: 'done' }],
        ])
      );

      server.use(http.all(`${RADARR_BASE}/*`, () => new HttpResponse(null, { status: 400 })));
      expect(await task(id).run([1, 2])).toEqual(
        new Map([
          [1, { outcome: 'notDone', reason: 'Test Radarr answered with an error (400)' }],
          [2, { outcome: 'notDone', reason: 'Test Radarr answered with an error (400)' }],
        ])
      );
    }
  );

  it('fails the refresh of the whole instance when it names no titles and the call fails', async () => {
    server.use(http.all(`${RADARR_BASE}/*`, () => new HttpResponse(null, { status: 400 })));

    await expect(task('refreshCollection').run([])).rejects.toThrow(
      'Radarr answered with an error (400)'
    );
  });
});
