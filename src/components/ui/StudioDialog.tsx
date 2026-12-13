'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

export function StudioDialog({ titleId, onDismiss, children }: {
  titleId: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="studio-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        // The desktop configuration panels have their own dismissal controls.
        if (!event.currentTarget.querySelector('[aria-modal="true"]')) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
