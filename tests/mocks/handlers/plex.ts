import { HttpResponse, http } from 'msw';
import { slicePage } from './slicePage';

const PLEX_URL = 'http://localhost:32400';

export const plexProviderHandlers = [
  http.get(`${PLEX_URL}/library/sections`, () => {
    return HttpResponse.json({
      MediaContainer: {
        Directory: [
          { key: '1', title: 'Movies', type: 'movie' },
          { key: '2', title: 'TV Shows', type: 'show' },
        ],
      },
    });
  }),

  http.get(`${PLEX_URL}/library/sections/:key/all`, ({ params, request }) => {
    const isMovies = params.key === '1';
    const items = [
      {
        ratingKey: isMovies ? '101' : '201',
        title: isMovies ? 'The Matrix' : 'Breaking Bad',
        type: isMovies ? 'movie' : 'show',
        year: isMovies ? 1999 : 2008,
        ...(isMovies ? { viewCount: 3, lastViewedAt: 1700000000 } : {}),
      },
    ];
    const start = Number(request.headers.get('X-Plex-Container-Start') ?? 0);
    const size = Number(request.headers.get('X-Plex-Container-Size') ?? items.length);
    return HttpResponse.json({
      MediaContainer: {
        totalSize: items.length,
        Metadata: slicePage(items, start, size),
      },
    });
  }),
];
