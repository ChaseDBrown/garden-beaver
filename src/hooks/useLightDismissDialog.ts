import { useEffect, useRef } from 'react';

export interface UseLightDismissDialogOptions {
  isOpen: boolean;
  onClose: (returnValue: string) => void;
  lightDismiss?: boolean;
}

function isOutsideRect(clientX: number, clientY: number, rect: DOMRect): boolean {
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

function closeDialogElement(dialog: HTMLDialogElement, returnValue?: string): void {
  if (!dialog.open && !dialog.hasAttribute('open')) return;
  if (typeof dialog.close === 'function') {
    dialog.close(returnValue);
  } else {
    if (returnValue !== undefined) {
      dialog.returnValue = returnValue;
    }
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  }
}

/**
 * Manages a native modal <dialog> using showModal(), returnValue reset on close,
 * and pointerdown/pointerup backdrop light-dismiss fallback when `closedBy` is unsupported.
 */
export function useLightDismissDialog({
  isOpen,
  onClose,
  lightDismiss = true,
}: UseLightDismissDialogOptions) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const currentlyOpen = dialog.open || dialog.hasAttribute('open');
    if (isOpen && !currentlyOpen) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!isOpen && currentlyOpen) {
      closeDialogElement(dialog);
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      const value = dialog.returnValue ?? '';
      dialog.returnValue = '';
      onCloseRef.current(value);
    };

    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !lightDismiss) return;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    let pressedOutside = false;

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutsideRect(e.clientX, e.clientY, dialog.getBoundingClientRect());
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutsideRect(e.clientX, e.clientY, dialog.getBoundingClientRect())) {
        closeDialogElement(dialog, '');
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [lightDismiss]);

  return { dialogRef, closeDialog: (val?: string) => dialogRef.current && closeDialogElement(dialogRef.current, val) };
}
