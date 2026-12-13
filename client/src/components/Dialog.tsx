import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  label: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** A modal that is open for as long as it is rendered. Escape and the backdrop close it. */
export function Dialog({ label, wide, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  // A drag that starts inside and ends outside must not close the dialog.
  const pressedOutside = useRef(false);

  // close() returns focus to where it was, then fires the close event.
  const close = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : undefined}
      aria-label={label}
      onClose={onClose}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === ref.current;
      }}
      onClick={(event) => {
        // The body fills the dialog, so a click on the dialog itself is on the backdrop.
        if (pressedOutside.current && event.target === ref.current) close();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <small>{label}</small>
          <button aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
