import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

type ModalDialogProps = {
  open: boolean;
  onClose: () => void;
  titleId: string;
  eyebrow: string;
  title: string;
  busy?: boolean;
  maxWidth?: "sm" | "md";
  children: ReactNode;
};

function pointerOutside(e: PointerEvent, dialog: HTMLDialogElement): boolean {
  const r = dialog.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

export function ModalDialog({
  open,
  onClose,
  titleId,
  eyebrow,
  title,
  busy = false,
  maxWidth = "md",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      if (busy) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      onClose();
    };

    const handleClose = () => {
      dialog.returnValue = "";
    };

    let pressedOutside = false;
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = pointerOutside(e, dialog);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (!busy && pressedOutside && pointerOutside(e, dialog)) {
        onClose();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);

    // Fallback light dismiss when native closedby="any" is unavailable.
    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    if (!supportsClosedBy) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener("pointerdown", handlePointerDown);
        dialog.removeEventListener("pointerup", handlePointerUp);
      }
    };
  }, [busy, onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: busy ? "none" : "any" } as Record<string, string>)}
      className={`modal-dialog modal-dialog--${maxWidth}`}
    >
      <div className="modal-surface">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h1 id={titleId} className="modal-title">
              {title}
            </h1>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={busy}
            aria-label={`Close ${title}`}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
