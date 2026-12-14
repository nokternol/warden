import type {
  SeerrIssue,
  SeerrPage,
  SeerrRequest,
} from '@server/modules/providers/connections/answers/seerr';
import {
  seerrIssue,
  seerrIssuePage,
  seerrRequest,
  seerrRequestPage,
} from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';

// Request and issue payloads served identically by an Overseerr server (port 5055) and a
// Seerr server (port 5056): Seerr is API-compatible with Overseerr.
const REQUESTS = seerrRequestPage({
  results: [
    seerrRequest({
      id: 1,
      status: 2,
      type: 'movie',
      requestedBy: { id: 1, displayName: 'testuser', email: 'test@example.com' },
      media: { tmdbId: 603, title: 'The Matrix' },
    }),
  ],
  pageInfo: { results: 1 },
});

const ISSUES = seerrIssuePage({
  results: [
    seerrIssue({ id: 1, status: 1, media: { tmdbId: 603 } }),
    seerrIssue({ id: 2, status: 1, media: { tmdbId: 704 } }),
  ],
  pageInfo: { results: 2 },
});

export const seerrHandlers = [
  // Overseerr server
  http.get('http://localhost:5055/api/v1/request', () => {
    return HttpResponse.json<SeerrPage<SeerrRequest>>(REQUESTS);
  }),

  http.get('http://localhost:5055/api/v1/issue', () => {
    return HttpResponse.json<SeerrPage<SeerrIssue>>(ISSUES);
  }),

  // Seerr server
  http.get('http://localhost:5056/api/v1/request', () => {
    return HttpResponse.json<SeerrPage<SeerrRequest>>(REQUESTS);
  }),

  http.get('http://localhost:5056/api/v1/issue', () => {
    return HttpResponse.json<SeerrPage<SeerrIssue>>(ISSUES);
  }),
];
