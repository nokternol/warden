import { computeFieldIndex, scopeOf } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor } from '@contract/media';
import { PINNED_MEDIA_URL_PARAMETERS } from '@tests/fixtures/mediaUrlParameters';
import { describe, expect, it } from 'vitest';

const OFFERED = PINNED_MEDIA_URL_PARAMETERS.map(
  ({ key, contentTypes, dataType }) =>
    ({
      key,
      label: key,
      contentTypes,
      suppliedFor: [],
      dataType,
      ...(['number', 'string-list', 'instance-ids'].includes(dataType) ? { options: [] } : {}),
    }) as MediaRuleDescriptor
);

describe('Media URL parameters', () => {
  it('writes every offered rule under its pinned parameter name', () => {
    const index = computeFieldIndex(OFFERED);

    expect(OFFERED.map((rule) => index.paramNameFor(scopeOf(rule), rule.key))).toEqual(
      PINNED_MEDIA_URL_PARAMETERS.map(({ parameter }) => parameter)
    );
  });
});
