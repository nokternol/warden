import { dataTypeOf } from '@contract/schemas';
import { isOfferedRule, scope } from '@contract/scope';
import { MEDIA_RULES, type MediaRule } from '@server/modules/media';
import { PINNED_MEDIA_URL_PARAMETERS } from '@tests/fixtures/mediaUrlParameters';
import { describe, expect, it } from 'vitest';

const RULES: readonly MediaRule[] = Object.values(MEDIA_RULES).flat();

describe('the pinned Media URL parameters', () => {
  it('list exactly the offered rules, so a rule added or changed on the server is pinned too', () => {
    const offered = RULES.filter((rule) => isOfferedRule(scope, rule.key)).map(
      ({ key, contentTypes }) => ({
        key,
        contentTypes: [...contentTypes],
        dataType: dataTypeOf(key),
      })
    );
    const pinned = PINNED_MEDIA_URL_PARAMETERS.map(({ key, contentTypes, dataType }) => ({
      key,
      contentTypes: [...contentTypes],
      dataType,
    }));

    expect(pinned).toHaveLength(offered.length);
    expect(pinned).toEqual(expect.arrayContaining(offered));
  });
});
