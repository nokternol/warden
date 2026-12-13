import type { Story } from '@ladle/react';
import { useState } from 'react';
import { MobileRangeInputs } from './index';

function Controlled({ initialMin, initialMax }: { initialMin?: number; initialMax?: number }) {
  const [yearMin, setYearMin] = useState<number | undefined>(initialMin);
  const [yearMax, setYearMax] = useState<number | undefined>(initialMax);
  return (
    <div className="space-y-3 max-w-sm">
      <MobileRangeInputs
        label="Year"
        min={yearMin}
        max={yearMax}
        heldRange={{ min: 1990, max: 2024 }}
        onMinChange={setYearMin}
        onMaxChange={setYearMax}
      />
      <p className="text-xs text-text-muted font-mono">
        yearMin: <span className="text-text-secondary">{yearMin ?? 'undefined'}</span> yearMax:{' '}
        <span className="text-text-secondary">{yearMax ?? 'undefined'}</span>
      </p>
    </div>
  );
}

export const Empty: Story = () => (
  <div className="bg-surface-panel p-6">
    <Controlled />
  </div>
);

export const WithRange: Story = () => (
  <div className="bg-surface-panel p-6">
    <Controlled initialMin={2000} initialMax={2010} />
  </div>
);
