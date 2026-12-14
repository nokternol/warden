import type {
  SonarrProfile,
  SonarrRootFolder,
  SonarrSeries,
  SonarrTag,
} from '@server/modules/providers/connections/answers/sonarr';
import {
  sonarrProfile,
  sonarrRootFolder,
  sonarrSeries,
  sonarrTag,
} from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';

const SONARR_URL = 'http://localhost:8989/api/v3';

const SERIES = [
  sonarrSeries({
    id: 1,
    title: 'Breaking Bad',
    status: 'ended',
    tvdbId: 81189,
    profileId: 1,
    qualityProfileId: 1,
    languageProfileId: 1,
    tags: [1],
    path: '/tv/Breaking Bad',
    seasons: [{ seasonNumber: 1, monitored: true }],
  }),
];
const PROFILES = [
  sonarrProfile({ id: 1, name: 'HD-1080p' }),
  sonarrProfile({ id: 2, name: 'Any' }),
];
const ROOT_FOLDERS = [sonarrRootFolder({ id: 1, path: '/tv', freeSpace: 2000000 })];
const TAGS = [sonarrTag({ id: 1, label: 'drama' })];

export const sonarrHandlers = [
  http.get(`${SONARR_URL}/series`, () => {
    return HttpResponse.json<SonarrSeries[]>(SERIES);
  }),

  http.get(`${SONARR_URL}/qualityprofile`, () => {
    return HttpResponse.json<SonarrProfile[]>(PROFILES);
  }),

  http.get(`${SONARR_URL}/rootfolder`, () => {
    return HttpResponse.json<SonarrRootFolder[]>(ROOT_FOLDERS);
  }),

  http.get(`${SONARR_URL}/tag`, () => {
    return HttpResponse.json<SonarrTag[]>(TAGS);
  }),
];
