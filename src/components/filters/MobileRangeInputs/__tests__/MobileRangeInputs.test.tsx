import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@tests/helpers/component';
import { describe, expect, it, vi } from 'vitest';
import { MobileRangeInputs } from '../index';

const setup = (props: Partial<Parameters<typeof MobileRangeInputs>[0]> = {}) => {
  const setYearMin = vi.fn();
  const setYearMax = vi.fn();
  render(
    <MobileRangeInputs
      label="Year"
      min={undefined}
      max={undefined}
      heldRange={{ min: 1990, max: 2024 }}
      onMinChange={setYearMin}
      onMaxChange={setYearMax}
      {...props}
    />
  );
  return { setYearMin, setYearMax };
};

describe('MobileRangeInputs', () => {
  it('offers the held range as placeholders when nothing is set', () => {
    setup();
    expect(screen.getByLabelText('From')).toHaveAttribute('placeholder', '1990');
    expect(screen.getByLabelText('To')).toHaveAttribute('placeholder', '2024');
    expect(screen.getByLabelText('From')).toHaveValue(null);
  });

  it('shows the current bounds', () => {
    setup({ min: 2000, max: 2010 });
    expect(screen.getByLabelText('From')).toHaveValue(2000);
    expect(screen.getByLabelText('To')).toHaveValue(2010);
  });

  it('emits a typed bound as a number, per side', () => {
    const { setYearMin, setYearMax } = setup();
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2001' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2015' } });
    expect(setYearMin).toHaveBeenCalledWith(2001);
    expect(setYearMax).toHaveBeenCalledWith(2015);
  });

  it('emits undefined when a bound is emptied', () => {
    const { setYearMin } = setup({ min: 2000 });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    expect(setYearMin).toHaveBeenCalledWith(undefined);
  });
});
