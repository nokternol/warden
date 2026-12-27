import Button from '@app/components/Button';
import type { Story } from '@ladle/react';
import { useState } from 'react';
import SidePanel from './index';

/** Opens over the page and closes by Escape, its button or a click outside. */
export const Openable: Story = () => {
  const [open, setOpen] = useState(true);
  return (
    <div className="p-6">
      <Button onClick={() => setOpen(true)}>Open the panel</Button>
      <SidePanel open={open} onClose={() => setOpen(false)} title="The Matrix" subtitle={1999}>
        <p className="text-sm text-text-secondary">What the panel is about.</p>
      </SidePanel>
    </div>
  );
};
