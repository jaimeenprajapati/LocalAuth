import { useState, type FormEvent } from "react";
import { AlertCircle, Save } from "lucide-react";
import type { Entry } from "../types";
import { ModalDialog } from "./ModalDialog";
import { Spinner } from "./Spinner";

type RenameModalProps = {
  entry: Entry | null;
  isSaving: boolean;
  error: string;
  onClose: () => void;
  onSave: (id: string, name: string) => Promise<void>;
};

export function RenameModal({ entry, isSaving, error, onClose, onSave }: RenameModalProps) {
  return (
    <ModalDialog
      open={Boolean(entry)}
      onClose={onClose}
      titleId="rename-account-title"
      eyebrow="ACCOUNT DISPLAY"
      title="Rename account"
      busy={isSaving}
      maxWidth="sm"
    >
      {entry && (
        <RenameForm
          key={entry.id}
          entry={entry}
          isSaving={isSaving}
          error={error}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </ModalDialog>
  );
}

function RenameForm({
  entry,
  isSaving,
  error,
  onClose,
  onSave,
}: {
  entry: Entry;
  isSaving: boolean;
  error: string;
  onClose: () => void;
  onSave: (id: string, name: string) => Promise<void>;
}) {
  const [name, setName] = useState(() => entry.name || entry.issuer || entry.account);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving || !name.trim()) return;
    await onSave(entry.id, name.trim());
  }

  return (
    <form className="modal-form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="rename-display-name">Display name</label>
        <input
          id="rename-display-name"
          type="text"
          autoFocus
          maxLength={48}
          value={name}
          disabled={isSaving}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Work VPN"
          required
        />
        <p className="fine-print">
          Changes only the label shown in LocalAuth. Your issuer, secret, and OTP codes remain
          untouched.
        </p>
      </div>

      {error && (
        <div className="alert-banner alert-banner--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="modal-actions">
        <button type="button" className="secondary" disabled={isSaving} onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className="primary"
          disabled={isSaving || !name.trim()}
          aria-busy={isSaving}
        >
          {isSaving ? (
            <>
              <Spinner size="sm" />
              <span>Saving…</span>
            </>
          ) : (
            <>
              <Save size={15} aria-hidden="true" />
              <span>Save name</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
