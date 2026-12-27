import { api } from '@server/kernel/api';
import type { AdditionsCradle } from './additions.registrations';

/** The additions procedures: the list of found titles the library does not hold, and a theme's evidence. */
export function createAdditionsProcedures(cradle: Pick<AdditionsCradle, 'additionsReader'>) {
  const { additionsReader } = cradle;

  return api.additions.router({
    list: api.additions.list.handler(({ input }) =>
      additionsReader.list(input.contentType, { limit: input.limit, offset: input.offset })
    ),
    theme: api.additions.theme.handler(({ input }) =>
      additionsReader.theme(input.contentType, input.theme)
    ),
  });
}
