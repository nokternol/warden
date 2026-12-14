import type {
  PlexSectionItemsAnswer,
  PlexSectionsAnswer,
} from '@server/modules/providers/connections/answers/plex';
import {
  plexLibrary,
  plexMediaItem,
  plexSectionItemsAnswer,
  plexSectionsAnswer,
} from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';
import { slicePage } from './slicePage';

const PLEX_URL = 'http://localhost:32400';

const SECTIONS = plexSectionsAnswer({
  MediaContainer: {
    Directory: [
      plexLibrary({ key: '1', title: 'Movies', type: 'movie' }),
      plexLibrary({ key: '2', title: 'TV Shows', type: 'show' }),
    ],
  },
});

const MOVIES = [
  plexMediaItem({
    ratingKey: '101',
    title: 'The Matrix',
    type: 'movie',
    year: 1999,
    viewCount: 3,
    lastViewedAt: 1700000000,
  }),
];
const SHOWS = [
  plexMediaItem({ ratingKey: '201', title: 'Breaking Bad', type: 'show', year: 2008 }),
];

export const plexProviderHandlers = [
  http.get(`${PLEX_URL}/library/sections`, () => {
    return HttpResponse.json<PlexSectionsAnswer>(SECTIONS);
  }),

  http.get(`${PLEX_URL}/library/sections/:key/all`, ({ params, request }) => {
    const items = params.key === '1' ? MOVIES : SHOWS;
    const start = Number(request.headers.get('X-Plex-Container-Start') ?? 0);
    const size = Number(request.headers.get('X-Plex-Container-Size') ?? items.length);
    return HttpResponse.json<PlexSectionItemsAnswer>(
      plexSectionItemsAnswer({
        MediaContainer: { totalSize: items.length, Metadata: slicePage(items, start, size) },
      })
    );
  }),
];
