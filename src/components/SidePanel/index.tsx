import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from 'react';

export interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  /** What assistive technology calls the panel, when the title alone does not say. */
  label?: string;
  children: ReactNode;
}

/**
 * A panel over the page's right side, filling a phone's screen. Focus stays inside while it is
 * open and goes back to where it was; Escape, the close button and a click outside close it.
 */
export default function SidePanel({ open, ...panel }: SidePanelProps) {
  return open ? <OpenPanel {...panel} /> : null;
}

function OpenPanel({ onClose, title, subtitle, label, children }: Omit<SidePanelProps, 'open'>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  // Closed as it leaves the page, before its element does, so the browser gives focus back.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const before = document.activeElement;
    dialog?.showModal();
    // Opens on the panel, which is read by its title, not on its first control, which is Close.
    dialog?.focus();
    return () => {
      dialog?.close();
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    // The dialog fills the screen, so a click on it and not on the panel is a click outside. A drag
    // that starts in the panel and ends outside also clicks the dialog, and is not one.
    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = event.target === dialog;
    };
    const onClick = (event: MouseEvent) => {
      if (event.target === dialog && pressedOutside) onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('click', onClick);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('click', onClick);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-label={label}
      aria-labelledby={label === undefined ? headingId : undefined}
      className="m-0 h-dvh max-h-none w-screen max-w-none border-none bg-transparent p-0 outline-none backdrop:bg-scrim/60"
    >
      <div className="ml-auto flex h-full w-full flex-col bg-surface-elevated shadow-card-elevated sm:max-w-md">
        <div className="flex items-start justify-between gap-3 border-b border-divider p-4">
          <div className="min-w-0">
            <h2
              id={headingId}
              className="break-words text-lg font-semibold text-text-primary"
            >
              {title}
            </h2>
            {subtitle !== undefined && <p className="text-sm text-text-secondary">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 flex-shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-surface-panel hover:text-text-primary max-lg:size-11"
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
