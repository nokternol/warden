import type {
  JellyfinItemsAnswer,
  JellyfinLibrary,
} from '@server/modules/providers/connections/answers/jellyfin';
import { jellyfinItem, jellyfinItemsAnswer, jellyfinLibrary } from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';

const JELLYFIN_URL = 'http://localhost:8096';

const LIBRARIES = [
  jellyfinLibrary({ Name: 'Movies', ItemId: 'aaaaaa', CollectionType: 'movies' }),
  jellyfinLibrary({ Name: 'TV Shows', ItemId: 'bbbbbb', CollectionType: 'tvshows' }),
];

const MOVIE_ITEMS = jellyfinItemsAnswer({
  Items: [jellyfinItem({ Id: 'item1', Name: 'The Matrix', Type: 'Movie' })],
  TotalRecordCount: 1,
});
const SERIES_ITEMS = jellyfinItemsAnswer({
  Items: [jellyfinItem({ Id: 'item1', Name: 'Breaking Bad', Type: 'Series' })],
  TotalRecordCount: 1,
});

export const jellyfinHandlers = [
  http.get(`${JELLYFIN_URL}/Library/VirtualFolders`, () => {
    return HttpResponse.json<JellyfinLibrary[]>(LIBRARIES);
  }),

  http.get(`${JELLYFIN_URL}/Users/:userId/Items`, ({ request }) => {
    const url = new URL(request.url);
    const parentId = url.searchParams.get('ParentId');
    return HttpResponse.json<JellyfinItemsAnswer>(
      parentId === 'aaaaaa' ? MOVIE_ITEMS : SERIES_ITEMS
    );
  }),
];
