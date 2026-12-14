import { describeFinding, type ReadinessFinding } from '@contract/readiness';
import { render, screen } from '@testing-library/react';
import { readinessFinding } from '@tests/factories/anyProgram';
import { describe, expect, it } from 'vitest';
import ReadinessNotice from '../index';

const finding = (kind: ReadinessFinding['kind'], message: string): ReadinessFinding =>
  readinessFinding({ id: `${kind}:${message}`, kind, providerIds: [], message, clears: '' });

describe('ReadinessNotice', () => {
  it("states each finding's message", () => {
    render(
      <ReadinessNotice
        findings={[
          finding(
            'inactive-instance',
            'Tags filter names Radarr instance 3, which is not an active provider'
          ),
          finding('data-incomplete', "Watched filter's data is incomplete"),
        ]}
      />
    );
    const notice = screen.getByRole('status', { name: 'Filter warnings' });
    expect(notice).toHaveTextContent(
      'Tags filter names Radarr instance 3, which is not an active provider'
    );
    // Informational findings are said by the copy's As of line instead.
    expect(notice).not.toHaveTextContent("Watched filter's data is incomplete");
  });

  it('renders nothing when there is no finding', () => {
    const { container } = render(<ReadinessNotice findings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says what clears each finding', () => {
    const worded = describeFinding({
      kind: 'no-provider',
      ruleLabel: 'Watched',
      supplierLabels: ['Plex', 'Tautulli'],
      offered: true,
    });
    render(
      <ReadinessNotice
        findings={[readinessFinding({ id: 'a', kind: 'no-provider', providerIds: [], ...worded })]}
      />
    );
    expect(screen.getByRole('status', { name: 'Filter warnings' })).toHaveTextContent(
      'Activate a Plex or Tautulli provider.'
    );
  });
});
