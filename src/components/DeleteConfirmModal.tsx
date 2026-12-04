import { AlertTriangle, Trash2 } from "lucide-react";
import type { Entry } from "../types";
import { ModalDialog } from "./ModalDialog";
import { Spinner } from "./Spinner";

type DeleteConfirmModalProps = {
  entry: Entry | null;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: (id: string) => Promise<void>;
};

export function DeleteConfirmModal({
  entry,
  isDeleting,
  onClose,
  onConfirm,
}: DeleteConfirmModalProps) {
  const displayName = entry ? entry.name || entry.issuer || "Authenticator" : "";

  return (
    <ModalDialog
      open={Boolean(entry)}
      onClose={onClose}
      titleId="delete-account-title"
      eyebrow="REMOVE ACCOUNT"
      title="Remove this account?"
      busy={isDeleting}
      maxWidth="sm"
    >
      <div className="delete-summary">
        <div className="delete-warning-icon" aria-hidden="true">
          <AlertTriangle size={20} />
        </div>
        <div>
          <p className="delete-account-name">{displayName}</p>
          {entry?.account && <p className="muted">{entry.account}</p>}
        </div>
      </div>

      <p className="muted">
        This permanently removes the secret key from your encrypted local vault. Make sure you have
        another 2FA method or backup codes saved before deleting.
      </p>

      <div className="modal-actions">
        <button
          type="button"
          className="secondary"
          autoFocus
          disabled={isDeleting}
          onClick={onClose}
        >
          Keep account
        </button>
        <button
          type="button"
          className="danger-button"
          disabled={isDeleting || !entry}
          aria-busy={isDeleting}
          onClick={() => entry && void onConfirm(entry.id)}
        >
          {isDeleting ? (
            <>
              <Spinner size="sm" />
              <span>Removing…</span>
            </>
          ) : (
            <>
              <Trash2 size={15} aria-hidden="true" />
              <span>Remove account</span>
            </>
          )}
        </button>
      </div>
    </ModalDialog>
  );
}
