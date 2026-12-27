import { contract } from '@contract/index';
import { mockProcedure } from '../contract';

export const additionsHandlers = [
  mockProcedure(contract.additions.list, () => ({
    data: [
      {
        tmdbId: 900,
        title: 'Found A',
        year: 2001,
        link: 'https://finder.invalid/movie/900',
        themes: [{ name: 'musical', held: 6, watched: 6, viewers: 1 }],
      },
    ],
    total: 1,
    records: [],
    waitingFor: null,
  })),
  mockProcedure(contract.additions.theme, ({ request }) => {
    const theme = new URL(request.url).searchParams.get('theme') ?? '';
    return {
      name: theme,
      held: 6,
      watched: 6,
      viewers: 1,
      titles: [
        { title: 'Musical 0', year: 2000, playCount: 1, viewers: [{ viewer: 'Ann', plays: 1 }] },
      ],
    };
  }),
];
