import type { PositionState } from '@app/lib/pagedResult';
import { fireEvent, render, screen } from '@tests/helpers/component';
import { describe, expect, it, vi } from 'vitest';
import { BrowseResults, type MediaSlice } from '../index';

function slice(overrides: Partial<MediaSlice<string>>): MediaSlice<string> {
  return {
    total: null,
    at: () => ({ loading: true }),
    isLoading: false,
    requestKey: 'movie|[]|',
    report: () => {},
    retry: () => {},
    ...overrides,
  };
}

function Results({ results }: { results: MediaSlice<string> }) {
  return (
    <BrowseResults
      contentType="movie"
      results={results}
      shown
      density="normal"
      sourceLabel="Radarr"
      filtered={false}
      onClearFilters={() => {}}
      renderItem={(title) => <div key={title}>{title}</div>}
    />
  );
}

describe('BrowseResults', () => {
  it('a failed page shows the error with Retry above the list, its positions say they could not load, and titles shown stay', () => {
    const at = (position: number): PositionState<string> =>
      position < 2 ? { item: `Title ${position}` } : { failed: true };

    render(<Results results={slice({ total: 10, at, error: new Error('server down') })} />);

    expect([
      screen.getByRole('button', { name: /retry/i }) !== null,
      screen.getAllByText("Couldn't load").length > 0,
      screen.getByText('Title 0') !== null,
    ]).toEqual([true, true, true]);
  });

  it('a title that could not load offers to try again where it stands', async () => {
    const retry = vi.fn();
    const at = (position: number): PositionState<string> =>
      position < 2 ? { item: `Title ${position}` } : { failed: true };
    render(<Results results={slice({ total: 10, at, error: new Error('server down'), retry })} />);

    fireEvent.click(screen.getAllByRole('button', { name: /couldn't load.*try again/i })[0]);

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('a failed first page shows the error alone', () => {
    render(<Results results={slice({ total: null, error: new Error('server down') })} />);

    expect([
      screen.getByRole('button', { name: /retry/i }) !== null,
      screen.queryAllByTestId('media-card-skeleton').length,
    ]).toEqual([true, 0]);
  });
});
