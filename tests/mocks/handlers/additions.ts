import { contract } from '@contract/index';
import { addition, additionTheme, themeEvidence } from '@tests/factories/anyProgram';
import { mockProcedure } from '../contract';

export const additionsHandlers = [
  mockProcedure(contract.additions.list, () => ({
    data: [
      addition({ tmdbId: 900, title: 'Found A', themes: [additionTheme({ name: 'musical' })] }),
      addition({ tmdbId: 901, title: 'Found B', themes: [additionTheme({ name: 'musical' })] }),
    ],
    total: 2,
    records: [],
    waitingFor: null,
  })),
  mockProcedure(contract.additions.theme, ({ request }) =>
    themeEvidence({
      name: new URL(request.url).searchParams.get('theme') ?? '',
      titles: [
        { title: 'Musical 0', year: 2000, playCount: 1, viewers: [{ viewer: 'Ann', plays: 1 }] },
      ],
    })
  ),
];
