import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSeries } from '../useSeries';

describe('useSeries', () => {
  it('loads the first page of series', async () => {
    const { result } = renderHook(() => useSeries());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.at(0)).toEqual({
      item: expect.objectContaining({ title: expect.any(String) }),
    });
  });
});
