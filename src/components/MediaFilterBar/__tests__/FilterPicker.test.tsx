import '@testing-library/jest-dom/vitest';
import type { MediaRuleDescriptor } from '@contract/media';
import { render, screen } from '@tests/helpers/component';
import { describe, expect, it, vi } from 'vitest';
import { FilterPicker, type PickerEntry } from '../FilterPicker';

const watched: MediaRuleDescriptor = {
  key: 'watched',
  label: 'Watched',
  dataType: 'boolean',
  contentTypes: ['movie'],
  suppliedFor: ['movie'],
};

const entry: PickerEntry = { rule: watched, scope: 'movie', group: 'Play History' };

describe('FilterPicker', () => {
  it('offers rules that become hidden after it first rendered with none', () => {
    const { rerender } = render(<FilterPicker entries={[]} onPick={vi.fn()} />);

    rerender(<FilterPicker entries={[['Play History', [entry]]]} onPick={vi.fn()} />);

    expect(screen.getByRole('button', { name: /add filter/i })).toBeInTheDocument();
  });
});
