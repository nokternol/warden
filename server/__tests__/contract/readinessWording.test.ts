/**
 * The one wording of every filter readiness finding, shared by the server and the client.
 *
 * Run: vitest run --project server
 */
import { describeFinding, describeLeftOut, type FindingDescription } from '@contract/readiness';
import { describe, expect, it } from 'vitest';

describe('describeFinding', () => {
  const cases: [FindingDescription, string, RegExp][] = [
    [
      { kind: 'no-library', contentType: 'movie', sourceLabel: 'Radarr' },
      'There is no movie library: no Radarr provider is active',
      /Activate a Radarr provider/,
    ],
    [
      {
        kind: 'no-provider',
        ruleLabel: 'Watched',
        supplierLabels: ['Plex', 'Jellyfin', 'Tautulli'],
        offered: true,
      },
      'Watched filter needs a Plex, Jellyfin or Tautulli provider, and none is active',
      /Activate a Plex, Jellyfin or Tautulli provider/,
    ],
    [
      {
        kind: 'no-provider',
        ruleLabel: 'Production status',
        supplierLabels: ['TMDB'],
        offered: false,
      },
      'Production status filter needs a TMDB provider, which Warden does not offer',
      /without this filter/,
    ],
    [
      { kind: 'unknown-rule', ruleKey: 'retiredRule' },
      'A filter names a rule that no longer exists: retiredRule',
      /without this filter/,
    ],
    [
      {
        kind: 'inactive-instance',
        ruleLabel: 'Tags',
        instance: { id: 3, typeLabel: 'Radarr' },
      },
      'Tags filter names Radarr instance 3, which is not an active provider',
      /Activate Radarr instance 3/,
    ],
    [
      { kind: 'inactive-instance', ruleLabel: 'Tags', instance: { id: 9 } },
      'Tags filter names Provider instance 9, which is not an active provider',
      /without this filter/,
    ],
    [
      {
        kind: 'inactive-instance',
        ruleLabel: 'Tags',
        instance: { id: 2, typeLabel: 'Sonarr' },
        expectedLabel: 'Radarr',
      },
      'Tags filter names Sonarr instance 2, which is not a Radarr provider',
      /naming a Radarr instance/,
    ],
    [
      { kind: 'data-incomplete', ruleLabel: 'Watched' },
      "Watched filter's data is incomplete: a provider that supplies it has not refreshed",
      /next refreshes successfully/,
    ],
  ];

  it.each(cases)('words %o', (description, message, clears) => {
    const worded = describeFinding(description);
    expect(worded.message).toBe(message);
    expect(worded.clears).toMatch(clears);
  });
});

describe('describeLeftOut', () => {
  it.each([
    {
      leftOut: { count: 1, facts: ['Watched'] },
      sentence: '1 title left out: no connected service has reported Watched for it',
    },
    {
      leftOut: { count: 2, facts: ['Watched'] },
      sentence: '2 titles left out: no connected service has reported Watched for them',
    },
    {
      leftOut: { count: 3, facts: ['Watched', 'Has issue'] },
      sentence:
        '3 titles left out: no connected service has reported Watched or Has issue for them',
    },
    {
      leftOut: { count: 3, facts: ['Watched', 'Has issue', 'Labels'] },
      sentence:
        '3 titles left out: no connected service has reported Watched, Has issue or Labels for them',
    },
  ])('says $sentence', ({ leftOut, sentence }) => {
    expect(describeLeftOut(leftOut)).toBe(sentence);
  });
});
