import { additionsHandlers } from './additions';
import { arrListFallbacks } from './arrLists';
import { authHandlers } from './auth';
import { automationRunHandlers } from './automationRuns';
import { automationsHandlers, mediaQueriesHandlers } from './automations';
import { backdropsHandlers } from './backdrops';
import { jellyfinHandlers } from './jellyfin';
import { mediaHandlers } from './media';
import { plexProviderHandlers } from './plex';
import { providersHandlers } from './providers';
import { radarrHandlers } from './radarr';
import { seerrHandlers } from './seerr';
import { settingsHandlers } from './settings';
import { sonarrHandlers } from './sonarr';
import { tautulliHandlers } from './tautulli';
import { tvMazeHandlers } from './tvmaze';

export const handlers = [
  ...additionsHandlers,
  ...authHandlers,
  ...automationsHandlers,
  ...mediaQueriesHandlers,
  ...automationRunHandlers,
  ...backdropsHandlers,
  ...radarrHandlers,
  ...sonarrHandlers,
  ...tautulliHandlers,
  ...jellyfinHandlers,
  ...seerrHandlers,
  ...plexProviderHandlers,
  ...providersHandlers,
  ...settingsHandlers,
  ...mediaHandlers,
  ...arrListFallbacks,
  ...tvMazeHandlers,
];
