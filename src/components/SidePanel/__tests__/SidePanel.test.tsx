import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import SidePanel from '../index';

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <SidePanel open={open} onClose={() => setOpen(false)} title="The Matrix">
        <p>Inside</p>
      </SidePanel>
    </>
  );
}

/** What the browser tells an open dialog when Escape is pressed. */
function pressEscape() {
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
}

/** A press and release on the dialog itself, which fills the screen behind the panel. */
function clickOutside() {
  fireEvent.pointerDown(screen.getByRole('dialog'));
  fireEvent.click(screen.getByRole('dialog'));
}

describe('SidePanel', () => {
  it.each([
    ['its close button', () => userEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', pressEscape],
    ['a click outside it', clickOutside],
  ])('closes by %s and gives focus back', async (_name, closeIt) => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    expect(screen.getByRole('dialog', { name: 'The Matrix' })).toBeInTheDocument();

    await closeIt();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('opens on the panel itself, not on its close button', async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(screen.getByRole('dialog', { name: 'The Matrix' })).toHaveFocus();
  });

  it('stays open when text selected inside it is released outside', async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    fireEvent.pointerDown(screen.getByText('Inside'));
    // The browser reports the click on what holds both ends of the drag: the dialog.
    fireEvent.click(screen.getByRole('dialog'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('stays open on a click inside it', async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    await userEvent.click(screen.getByText('Inside'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
