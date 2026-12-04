import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Upload } from "lucide-react";
import { ModalDialog } from "./ModalDialog";
import { Spinner } from "./Spinner";

type ImportBackupModalProps = {
  fileName: string | null;
  isImporting: boolean;
  error: string;
  onClearError: () => void;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
};

export function ImportBackupModal({
  fileName,
  isImporting,
  error,
  onClearError,
  onClose,
  onConfirm,
}: ImportBackupModalProps) {
  return (
    <ModalDialog
      open={Boolean(fileName)}
      onClose={onClose}
      titleId="import-backup-title"
      eyebrow="RESTORE VAULT"
      title="Decrypt backup file"
      busy={isImporting}
      maxWidth="sm"
    >
      {fileName && (
        <ImportBackupForm
          key={fileName}
          fileName={fileName}
          isImporting={isImporting}
          error={error}
          onClearError={onClearError}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    </ModalDialog>
  );
}

function ImportBackupForm({
  fileName,
  isImporting,
  error,
  onClearError,
  onClose,
  onConfirm,
}: {
  fileName: string;
  isImporting: boolean;
  error: string;
  onClearError: () => void;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState("");

  const displayError = error || localError;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isImporting) return;
    setLocalError("");
    onClearError();
    if (!password) {
      setLocalError("Enter the master password used to encrypt this backup.");
      return;
    }
    await onConfirm(password);
  }

  return (
    <form className="modal-form" onSubmit={handleSubmit} noValidate>
      <p className="muted">
        Enter the master password for <strong>{fileName}</strong>. Restoring replaces your current
        vault accounts and re-encrypts them under your active vault key.
      </p>

      <div className="field">
        <label htmlFor="backup-password">Backup password</label>
        <div className="input-with-action">
          <input
            id="backup-password"
            type={showPassword ? "text" : "password"}
            autoFocus
            autoComplete="current-password"
            value={password}
            disabled={isImporting}
            onChange={(e) => {
              setPassword(e.target.value);
              if (localError) setLocalError("");
              if (error) onClearError();
            }}
            placeholder="Enter backup master password"
            required
          />
          <button
            type="button"
            className="input-action-button"
            aria-pressed={showPassword}
            aria-label={showPassword ? "Hide password" : "Show password"}
            disabled={isImporting}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? (
              <EyeOff size={16} aria-hidden="true" />
            ) : (
              <Eye size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {displayError && (
        <div className="alert-banner alert-banner--error" role="alert">
          <div className="alert-banner-content">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{displayError}</span>
          </div>
        </div>
      )}

      <div className="modal-actions">
        <button type="button" className="secondary" disabled={isImporting} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={isImporting} aria-busy={isImporting}>
          {isImporting ? (
            <>
              <Spinner size="sm" />
              <span>Restoring…</span>
            </>
          ) : (
            <>
              <Upload size={15} aria-hidden="true" />
              <span>Restore backup</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
