import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { AlertCircle, Camera, KeyRound, Link2, LockKeyhole, QrCode, Upload } from "lucide-react";
import type { AddMethodTab } from "../types";
import { buildOtpAuthUri, errorText } from "../utils/totpUi";
import { ModalDialog } from "./ModalDialog";
import { Spinner } from "./Spinner";

type AddAccountModalProps = {
  open: boolean;
  onClose: () => void;
  onAddUri: (uri: string) => Promise<void>;
  isSubmitting: boolean;
  error: string;
  onClearError: () => void;
};

export function AddAccountModal({
  open,
  onClose,
  onAddUri,
  isSubmitting,
  error,
  onClearError,
}: AddAccountModalProps) {
  const [busyFromChild, setBusyFromChild] = useState(false);
  const busy = isSubmitting || busyFromChild;

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      titleId="add-account-title"
      eyebrow="NEW AUTHENTICATOR"
      title="Add an account"
      busy={busy}
    >
      {open && (
        <AddAccountForm
          onAddUri={onAddUri}
          isSubmitting={isSubmitting}
          error={error}
          onClearError={onClearError}
          onDecodingChange={setBusyFromChild}
        />
      )}
    </ModalDialog>
  );
}

function AddAccountForm({
  onAddUri,
  isSubmitting,
  error,
  onClearError,
  onDecodingChange,
}: {
  onAddUri: (uri: string) => Promise<void>;
  isSubmitting: boolean;
  error: string;
  onClearError: () => void;
  onDecodingChange: (decoding: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<AddMethodTab>("qr");
  const [uri, setUri] = useState("");
  const [issuer, setIssuer] = useState("");
  const [account, setAccount] = useState("");
  const [secret, setSecret] = useState("");
  const [algorithm, setAlgorithm] = useState<"SHA1" | "SHA256" | "SHA512">("SHA1");
  const [period, setPeriod] = useState<number>(30);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [isDecodingQr, setIsDecodingQr] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const onAddUriRef = useRef(onAddUri);
  const tabRefs = useRef<Record<AddMethodTab, HTMLButtonElement | null>>({
    qr: null,
    manual: null,
    uri: null,
  });

  useEffect(() => {
    onAddUriRef.current = onAddUri;
  }, [onAddUri]);

  const busy = isSubmitting || isDecodingQr;
  const displayError = error || localError;

  function stopCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraOpen(false);
    setCameraStarting(false);
  }

  function startCamera() {
    setLocalError("");
    onClearError();
    setCameraStarting(true);
    setCameraOpen(true);
  }

  useEffect(() => {
    if (!cameraOpen || !videoRef.current) return;
    let cancelled = false;
    const videoEl = videoRef.current;

    import("@zxing/browser")
      .then(({ BrowserQRCodeReader }) => {
        if (cancelled) return null;
        const reader = new BrowserQRCodeReader();
        return reader.decodeFromVideoDevice(undefined, videoEl, (result) => {
          if (result && !cancelled) {
            const text = result.getText();
            stopCamera();
            void onAddUriRef.current(text);
          }
        });
      })
      .then((controls) => {
        if (!controls) return;
        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
          setCameraStarting(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          stopCamera();
          setLocalError(
            "Could not access the camera. Check permissions or upload a QR image instead."
          );
        }
      });

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [cameraOpen]);

  async function processQrFile(file?: File) {
    if (!file || busy) return;
    setLocalError("");
    onClearError();
    setIsDecodingQr(true);
    onDecodingChange(true);
    const url = URL.createObjectURL(file);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      const result = await reader.decodeFromImageUrl(url);
      await onAddUri(result.getText());
    } catch (err) {
      const msg = errorText(err);
      setLocalError(
        msg.includes("QR") || msg.includes("Base32") || msg.includes("vault")
          ? msg
          : "Could not detect a valid TOTP QR code in that image."
      );
    } finally {
      URL.revokeObjectURL(url);
      setIsDecodingQr(false);
      onDecodingChange(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragActive(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processQrFile(file);
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const order: AddMethodTab[] = ["qr", "manual", "uri"];
    const idx = order.indexOf(activeTab);
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % order.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = order.length - 1;

    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = order[nextIdx];
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  }

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setLocalError("");
    onClearError();

    if (!issuer.trim()) {
      setLocalError("Enter a service or issuer name (for example, GitHub).");
      return;
    }
    const cleanedSecret = secret.replace(/\s+/g, "");
    if (cleanedSecret.length < 16) {
      setLocalError("Enter a valid Base32 secret key.");
      return;
    }
    const generated = buildOtpAuthUri({
      issuer,
      account,
      secret: cleanedSecret,
      algorithm,
      period,
    });
    await onAddUri(generated);
  }

  async function handleUriSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setLocalError("");
    onClearError();
    if (!uri.trim()) {
      setLocalError("Paste an otpauth://totp/... provisioning URI.");
      return;
    }
    await onAddUri(uri.trim());
  }

  return (
    <>
      <div
        className="tablist"
        role="tablist"
        aria-label="Account import method"
        onKeyDown={handleTabKeyDown}
      >
        <button
          ref={(el) => {
            tabRefs.current.qr = el;
          }}
          type="button"
          role="tab"
          id="tab-qr"
          aria-selected={activeTab === "qr"}
          tabIndex={activeTab === "qr" ? 0 : -1}
          disabled={busy}
          onClick={() => {
            setActiveTab("qr");
            setLocalError("");
          }}
        >
          <QrCode size={15} aria-hidden="true" />
          <span>QR code</span>
        </button>
        <button
          ref={(el) => {
            tabRefs.current.manual = el;
          }}
          type="button"
          role="tab"
          id="tab-manual"
          aria-selected={activeTab === "manual"}
          tabIndex={activeTab === "manual" ? 0 : -1}
          disabled={busy}
          onClick={() => {
            stopCamera();
            setActiveTab("manual");
            setLocalError("");
          }}
        >
          <KeyRound size={15} aria-hidden="true" />
          <span>Manual key</span>
        </button>
        <button
          ref={(el) => {
            tabRefs.current.uri = el;
          }}
          type="button"
          role="tab"
          id="tab-uri"
          aria-selected={activeTab === "uri"}
          tabIndex={activeTab === "uri" ? 0 : -1}
          disabled={busy}
          onClick={() => {
            stopCamera();
            setActiveTab("uri");
            setLocalError("");
          }}
        >
          <Link2 size={15} aria-hidden="true" />
          <span>Paste URI</span>
        </button>
      </div>

      {displayError && (
        <div className="alert-banner alert-banner--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{displayError}</span>
        </div>
      )}

      <div role="tabpanel" aria-labelledby="tab-qr" hidden={activeTab !== "qr"}>
        <div className="tabpanel-body">
          <div className="scan-options">
            <button
              type="button"
              className={`scan-option ${cameraOpen ? "scan-option--active" : ""}`}
              disabled={busy}
              onClick={() => {
                if (cameraOpen) stopCamera();
                else startCamera();
              }}
            >
              <Camera size={20} aria-hidden="true" />
              <strong>{cameraOpen ? "Stop webcam" : "Scan with camera"}</strong>
              <span>
                {cameraOpen ? "Close live QR viewfinder" : "Use your webcam to read a QR code"}
              </span>
            </button>

            <label
              className={`scan-option ${dragActive ? "scan-option--drag" : ""} ${isDecodingQr ? "scan-option--busy" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
            >
              {isDecodingQr ? (
                <Spinner size="md" label="Decoding QR image" />
              ) : (
                <Upload size={20} aria-hidden="true" />
              )}
              <strong>{isDecodingQr ? "Reading QR code…" : "Upload QR image"}</strong>
              <span>
                {isDecodingQr
                  ? "Extracting provisioning secret"
                  : "Click or drop PNG, JPG, or WebP"}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  void processQrFile(file);
                }}
              />
            </label>
          </div>

          {cameraOpen && (
            <div className="camera-box" aria-busy={cameraStarting}>
              <div className="camera-viewport">
                <video ref={videoRef} muted playsInline />
                {cameraStarting && (
                  <div className="camera-overlay" role="status">
                    <Spinner size="md" label="Starting camera" />
                    <span>Starting camera…</span>
                  </div>
                )}
              </div>
              <button type="button" className="secondary full" onClick={stopCamera}>
                Stop camera
              </button>
            </div>
          )}
        </div>
      </div>

      <div role="tabpanel" aria-labelledby="tab-manual" hidden={activeTab !== "manual"}>
        <form className="tabpanel-body modal-form" onSubmit={handleManualSubmit} noValidate>
          <div className="form-row">
            <div className="field">
              <label htmlFor="manual-issuer">Service / Issuer</label>
              <input
                id="manual-issuer"
                type="text"
                value={issuer}
                disabled={busy}
                onChange={(e) => setIssuer(e.target.value)}
                placeholder="e.g. GitHub"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="manual-account">Account / Email</label>
              <input
                id="manual-account"
                type="text"
                value={account}
                disabled={busy}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="e.g. alex@domain.com"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="manual-secret">Secret key (Base32)</label>
            <input
              id="manual-secret"
              type="text"
              className="mono-input"
              value={secret}
              disabled={busy}
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="JBSW Y3DP EHPK 3PXP"
              required
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="manual-algorithm">Algorithm</label>
              <select
                id="manual-algorithm"
                value={algorithm}
                disabled={busy}
                onChange={(e) => setAlgorithm(e.target.value as "SHA1" | "SHA256" | "SHA512")}
              >
                <option value="SHA1">SHA-1 (Standard)</option>
                <option value="SHA256">SHA-256</option>
                <option value="SHA512">SHA-512</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="manual-period">Refresh interval</label>
              <select
                id="manual-period"
                value={period}
                disabled={busy}
                onChange={(e) => setPeriod(Number(e.target.value))}
              >
                <option value={30}>30 seconds</option>
                <option value={60}>60 seconds</option>
              </select>
            </div>
          </div>

          <button type="submit" className="primary full" disabled={busy} aria-busy={isSubmitting}>
            {isSubmitting ? (
              <>
                <Spinner size="sm" />
                <span>Encrypting & saving…</span>
              </>
            ) : (
              <span>Add to encrypted vault</span>
            )}
          </button>
        </form>
      </div>

      <div role="tabpanel" aria-labelledby="tab-uri" hidden={activeTab !== "uri"}>
        <form className="tabpanel-body modal-form" onSubmit={handleUriSubmit} noValidate>
          <div className="field">
            <label htmlFor="provisioning-uri">Provisioning URI</label>
            <textarea
              id="provisioning-uri"
              className="mono-input"
              value={uri}
              disabled={busy}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setUri(e.target.value)}
              placeholder="otpauth://totp/Issuer:account?secret=..."
              rows={3}
            />
          </div>
          <button type="submit" className="primary full" disabled={busy} aria-busy={isSubmitting}>
            {isSubmitting ? (
              <>
                <Spinner size="sm" />
                <span>Encrypting & saving…</span>
              </>
            ) : (
              <span>Add to encrypted vault</span>
            )}
          </button>
        </form>
      </div>

      <p className="fine-print">
        <LockKeyhole size={13} aria-hidden="true" />
        <span>QR decoding and URI parsing stay 100% on this device.</span>
      </p>
    </>
  );
}
