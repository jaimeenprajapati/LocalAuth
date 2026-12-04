import { useState, type FormEvent, type KeyboardEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { ThemeMode } from "../types";
import { Spinner } from "./Spinner";

type AuthScreenProps = {
  checkingVault: boolean;
  vaultExists: boolean;
  isUnlocking: boolean;
  error: string;
  notice?: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onClearError: () => void;
  onUnlock: (password: string, isCreate: boolean) => Promise<void>;
};

export function AuthScreen({
  checkingVault,
  vaultExists,
  isUnlocking,
  error,
  notice,
  theme,
  onToggleTheme,
  onClearError,
  onUnlock,
}: AuthScreenProps) {
  const isCreate = !vaultExists;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [localError, setLocalError] = useState("");

  const displayError = error || localError;
  const meetsLength = password.length >= 12;

  function checkCapsLock(e: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(e.getModifierState("CapsLock"));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isUnlocking || checkingVault) return;
    setLocalError("");
    onClearError();

    if (password.length < 12) {
      setLocalError("Use a master password with at least 12 characters.");
      return;
    }
    if (isCreate && password !== confirm) {
      setLocalError("Passwords do not match.");
      return;
    }
    await onUnlock(password, isCreate);
  }

  return (
    <main className="auth-shell">
      <div className="auth-topbar">
        <button
          type="button"
          className="icon-button"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        >
          {theme === "dark" ? (
            <Sun size={17} aria-hidden="true" />
          ) : (
            <Moon size={17} aria-hidden="true" />
          )}
        </button>
      </div>

      <section className="auth-card" aria-busy={checkingVault || isUnlocking}>
        <div className="brand-mark brand-mark--hero" aria-hidden="true">
          <ShieldCheck size={28} />
        </div>

        <div className="eyebrow">OFFLINE TOTP VAULT</div>

        {checkingVault ? (
          <div className="auth-checking">
            <h1>Preparing vault</h1>
            <p className="muted">Checking encrypted storage on this device…</p>
            <div className="auth-checking-row" role="status">
              <Spinner size="md" label="Checking encrypted vault" />
              <span>Verifying local vault status</span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <h1>{isCreate ? "Create your vault" : "Welcome back"}</h1>
            <p className="muted">
              {isCreate
                ? "No local vault exists yet. Choose a strong master password to encrypt your 2FA secrets on this device."
                : "Enter your master password to decrypt your local authenticator vault."}
            </p>

            {notice && !displayError && (
              <div className="alert-banner alert-banner--info" role="status">
                <div className="alert-banner-content">
                  <LockKeyhole size={15} aria-hidden="true" />
                  <span>{notice}</span>
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="master-password">Master password</label>
              <div className="input-with-action">
                <input
                  id="master-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoFocus
                  autoComplete={isCreate ? "new-password" : "current-password"}
                  value={password}
                  disabled={isUnlocking}
                  aria-invalid={displayError ? "true" : undefined}
                  aria-describedby={
                    displayError ? "auth-error" : isCreate ? "password-requirements" : undefined
                  }
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (localError) setLocalError("");
                    if (error) onClearError();
                  }}
                  onKeyUp={checkCapsLock}
                  onKeyDown={checkCapsLock}
                  placeholder="At least 12 characters"
                  required
                />
                <button
                  type="button"
                  className="input-action-button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  disabled={isUnlocking}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? (
                    <EyeOff size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
              {isCreate && (
                <div
                  id="password-requirements"
                  className={`field-hint ${meetsLength ? "field-hint--ok" : ""}`}
                >
                  {meetsLength ? (
                    <CheckCircle2 size={13} aria-hidden="true" />
                  ) : (
                    <LockKeyhole size={13} aria-hidden="true" />
                  )}
                  <span>{password.length} / 12+ characters required</span>
                </div>
              )}
              {capsLock && (
                <div className="field-warning" role="status">
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>Caps Lock is on</span>
                </div>
              )}
            </div>

            {isCreate && (
              <div className="field">
                <label htmlFor="confirm-password">Confirm password</label>
                <input
                  id="confirm-password"
                  name="confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirm}
                  disabled={isUnlocking}
                  aria-invalid={displayError ? "true" : undefined}
                  onChange={(e) => {
                    setConfirm(e.target.value);
                    if (localError) setLocalError("");
                    if (error) onClearError();
                  }}
                  onKeyUp={checkCapsLock}
                  onKeyDown={checkCapsLock}
                  placeholder="Re-enter master password"
                  required
                />
              </div>
            )}

            {displayError && (
              <div id="auth-error" className="alert-banner alert-banner--error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{displayError}</span>
              </div>
            )}

            <button
              type="submit"
              className="primary full"
              disabled={isUnlocking}
              aria-busy={isUnlocking}
            >
              {isUnlocking ? (
                <>
                  <Spinner size="sm" />
                  <span>{isCreate ? "Encrypting new vault…" : "Deriving key & unlocking…"}</span>
                </>
              ) : (
                <>
                  <LockKeyhole size={16} aria-hidden="true" />
                  <span>{isCreate ? "Create encrypted vault" : "Unlock vault"}</span>
                </>
              )}
            </button>

            <div className="privacy-note">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Argon2id + AES-256-GCM encrypted locally. Zero network calls.</span>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
