import { isOfferedRule, scope } from '@contract/scope';
import { MEDIA_RULES } from '@server/modules/media';
import type { Library } from '@server/modules/media/libraryCache';
import { describeRule } from '@server/modules/media/ruleRegistry';
import { PINNED_MEDIA_URL_PARAMETERS } from '@tests/fixtures/mediaUrlParameters';
import { describe, expect, it } from 'vitest';

/** A library copy holding nothing: no providers, titles or lists. */
const EMPTY_LIBRARY: Library = {
  copies: { movie: [], series: [] },
  providers: [],
  records: [],
  lists: new Map(),
  version: 0,
};

describe('the pinned Media URL parameters', () => {
  it('list exactly the offered rules, so a rule added or changed on the server is pinned too', () => {
    const offered = Object.values(MEDIA_RULES)
      .flatMap((entry) => describeRule(entry, EMPTY_LIBRARY, scope))
      .filter(({ key }) => isOfferedRule(scope, key))
      .map(({ key, contentTypes, dataType }) => ({
        key,
        contentTypes: [...contentTypes],
        dataType,
      }));
    const pinned = PINNED_MEDIA_URL_PARAMETERS.map(({ key, contentTypes, dataType }) => ({
      key,
      contentTypes: [...contentTypes],
      dataType,
    }));

    expect(pinned).toHaveLength(offered.length);
    expect(pinned).toEqual(expect.arrayContaining(offered));
  });
});
