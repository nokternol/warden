import type {
  RadarrMovie,
  RadarrProfile,
  RadarrRootFolder,
  RadarrTag,
} from '@server/modules/providers/connections/answers/radarr';
import {
  radarrMovie,
  radarrProfile,
  radarrRootFolder,
  radarrTag,
} from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';

const RADARR_URL = 'http://localhost:7878/api/v3';

const MOVIES = [
  radarrMovie({
    id: 1,
    title: 'The Matrix',
    tmdbId: 603,
    profileId: 1,
    qualityProfileId: 1,
    tags: [1, 2],
    folderName: '/movies/The Matrix (1999)',
    path: '/movies/The Matrix (1999)',
  }),
];
const PROFILES = [
  radarrProfile({ id: 1, name: 'HD-1080p' }),
  radarrProfile({ id: 2, name: 'Any' }),
];
const ROOT_FOLDERS = [radarrRootFolder({ id: 1, path: '/movies', freeSpace: 1000000 })];
const TAGS = [radarrTag({ id: 1, label: 'action' }), radarrTag({ id: 2, label: 'sci-fi' })];

export const radarrHandlers = [
  http.get(`${RADARR_URL}/movie`, ({ request }) => {
    const url = new URL(request.url);
    if (!url.searchParams.has('apikey') && !request.headers.get('X-Api-Key')) {
      return new HttpResponse(null, { status: 401 });
    }
    return HttpResponse.json<RadarrMovie[]>(MOVIES);
  }),

  http.get(`${RADARR_URL}/qualityprofile`, () => {
    return HttpResponse.json<RadarrProfile[]>(PROFILES);
  }),

  http.get(`${RADARR_URL}/rootfolder`, () => {
    return HttpResponse.json<RadarrRootFolder[]>(ROOT_FOLDERS);
  }),

  http.get(`${RADARR_URL}/tag`, () => {
    return HttpResponse.json<RadarrTag[]>(TAGS);
  }),
];
