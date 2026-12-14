import type {
  TautulliHistoryPage,
  TautulliResponse,
} from '@server/modules/providers/connections/answers/tautulli';
import { tautulliHistoryResponse, tautulliHistoryRow } from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';

const TAUTULLI_URL = 'http://localhost:8181';

// A live Tautulli v2 server's keys are numbers, and a grouped row merges several sessions.
const HISTORY = tautulliHistoryResponse({
  response: {
    result: 'success',
    data: {
      recordsFiltered: 2,
      data: [
        tautulliHistoryRow({
          row_id: 41,
          rating_key: 123,
          grandparent_rating_key: '',
          media_type: 'movie',
          title: 'The Matrix',
          user: 'testuser',
          watched_status: 1,
          duration: 7380,
          play_duration: 7380,
          stopped: 1700007380,
        }),
        tautulliHistoryRow({
          row_id: 42,
          rating_key: 456,
          grandparent_rating_key: 789,
          media_type: 'episode',
          title: 'Pilot',
          user: 'testuser',
          watched_status: 0.5,
          duration: 1200,
          play_duration: 600,
          stopped: 1700100600,
        }),
      ],
    },
  },
});

/** What Tautulli answers a command it does not know. */
interface TautulliError {
  response: { result: string; message: string };
}

export const tautulliHandlers = [
  http.get<never, never, TautulliResponse<TautulliHistoryPage> | TautulliError>(
    `${TAUTULLI_URL}/api/v2`,
    ({ request }) => {
      const url = new URL(request.url);
      const cmd = url.searchParams.get('cmd');

      if (cmd === 'get_history') {
        return HttpResponse.json<TautulliResponse<TautulliHistoryPage>>(HISTORY);
      }

      return HttpResponse.json<TautulliError>(
        { response: { result: 'error', message: 'Unknown command' } },
        { status: 400 }
      );
    }
  ),
];
