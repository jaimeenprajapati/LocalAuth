import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, LockKeyhole, Timer } from "lucide-react";
import { ModalDialog } from "./ModalDialog";
import { Spinner } from "./Spinner";

type SecurityModalProps = {
  open: boolean;
  autoLockMinutes: number;
  onChangeAutoLock: (minutes: number) => void;
  onClose: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  isChangingPassword: boolean;
  error: string;
  onClearError: () => void;
};

export function SecurityModal({
  open,
  autoLockMinutes,
  onChangeAutoLock,
  onClose,
  onChangePassword,
  isChangingPassword,
  error,
  onClearError,
}: SecurityModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="security-settings-title"
      eyebrow="VAULT SECURITY"
      title="Security settings"
      busy={isChangingPassword}
      maxWidth="sm"
    >
      {open && (
        <SecurityModalContent
          autoLockMinutes={autoLockMinutes}
          onChangeAutoLock={onChangeAutoLock}
          onClose={onClose}
          onChangePassword={onChangePassword}
          isChangingPassword={isChangingPassword}
          error={error}
          onClearError={onClearError}
        />
      )}
    </ModalDialog>
  );
}

function SecurityModalContent({
  autoLockMinutes,
  onChangeAutoLock,
  onClose,
  onChangePassword,
  isChangingPassword,
  error,
  onClearError,
}: Omit<SecurityModalProps, "open">) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [localError, setLocalError] = useState("");

  const displayError = error || localError;
  const meetsLength = newPassword.length >= 12;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isChangingPassword) return;
    setLocalError("");
    onClearError();

    if (!currentPassword) {
      setLocalError("Enter your current master password.");
      return;
    }
    if (newPassword.length < 12) {
      setLocalError("New master password must be at least 12 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError("New passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setLocalError("Choose a new password that differs from your current password.");
      return;
    }

    await onChangePassword(currentPassword, newPassword);
  }

  return (
    <>
      <div className="security-section">
        <div className="field">
          <label htmlFor="autolock-select">
            <span className="label-with-icon">
              <Timer size={14} aria-hidden="true" />
              <span>Auto-lock after inactivity</span>
            </span>
          </label>
          <select
            id="autolock-select"
            value={autoLockMinutes}
            disabled={isChangingPassword}
            onChange={(e) => onChangeAutoLock(Number(e.target.value))}
          >
            <option value={1}>1 minute</option>
            <option value={5}>5 minutes (Recommended)</option>
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={0}>Never</option>
          </select>
          <p className="fine-print fine-print--compact">
            {autoLockMinutes > 0
              ? `Clears decrypted codes from memory after ${autoLockMinutes} ${autoLockMinutes === 1 ? "minute" : "minutes"} idle.`
              : "Vault stays unlocked until you lock it or close the app."}
          </p>
        </div>
      </div>

      <div className="security-divider" role="separator" />

      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="security-subheading">
          <KeyRound size={15} aria-hidden="true" />
          <span>Change master password</span>
        </div>

        <div className="field">
          <label htmlFor="current-master-password">Current password</label>
          <div className="input-with-action">
            <input
              id="current-master-password"
              type={showPasswords ? "text" : "password"}
              autoComplete="current-password"
              value={currentPassword}
              disabled={isChangingPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                if (localError) setLocalError("");
                if (error) onClearError();
              }}
              placeholder="Enter current master password"
              required
            />
            <button
              type="button"
              className="input-action-button"
              aria-pressed={showPasswords}
              aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
              disabled={isChangingPassword}
              onClick={() => setShowPasswords((v) => !v)}
            >
              {showPasswords ? (
                <EyeOff size={16} aria-hidden="true" />
              ) : (
                <Eye size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="new-master-password">New password</label>
          <input
            id="new-master-password"
            type={showPasswords ? "text" : "password"}
            autoComplete="new-password"
            value={newPassword}
            disabled={isChangingPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              if (localError) setLocalError("");
              if (error) onClearError();
            }}
            placeholder="At least 12 characters"
            required
          />
          <div className={`field-hint ${meetsLength ? "field-hint--ok" : ""}`}>
            {meetsLength ? (
              <CheckCircle2 size={13} aria-hidden="true" />
            ) : (
              <LockKeyhole size={13} aria-hidden="true" />
            )}
            <span>{newPassword.length} / 12+ characters required</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="confirm-new-password">Confirm new password</label>
          <input
            id="confirm-new-password"
            type={showPasswords ? "text" : "password"}
            autoComplete="new-password"
            value={confirmPassword}
            disabled={isChangingPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (localError) setLocalError("");
              if (error) onClearError();
            }}
            placeholder="Re-enter new master password"
            required
          />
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
          <button
            type="button"
            className="secondary"
            disabled={isChangingPassword}
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="submit"
            className="primary"
            disabled={isChangingPassword}
            aria-busy={isChangingPassword}
          >
            {isChangingPassword ? (
              <>
                <Spinner size="sm" />
                <span>Re-encrypting…</span>
              </>
            ) : (
              <span>Update password</span>
            )}
          </button>
        </div>
      </form>
    </>
  );
}
