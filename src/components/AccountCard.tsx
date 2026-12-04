import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy, Pencil, Trash2 } from "lucide-react";
import type { Entry } from "../types";
import { formatOtpCode, getAvatarTone, getMonogram, getUrgency } from "../utils/totpUi";
import { ProgressRing } from "./ProgressRing";

type AccountCardProps = {
  entry: Entry;
  onRename: (entry: Entry) => void;
  onRequestDelete: (entry: Entry) => void;
  onCopySuccess?: (label: string) => void;
  onCopyError?: () => void;
};

let lastLiveAnnouncement = "";

export function AccountCard({
  entry,
  onRename,
  onRequestDelete,
  onCopySuccess,
  onCopyError,
}: AccountCardProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [liveStatus, setLiveStatus] = useState("");
  const timerRef = useRef<number | null>(null);

  const displayName = entry.name || entry.issuer || "Authenticator";
  const tone = getAvatarTone(entry.issuer || displayName);
  const monogram = getMonogram(displayName);
  const period = entry.period > 0 ? entry.period : 30;
  const urgency = getUrgency(entry.remaining, period);
  const progressPct = Math.max(0, Math.min(100, (entry.remaining / period) * 100));
  const showIssuerBadge =
    Boolean(entry.issuer) && entry.issuer.trim().toLowerCase() !== displayName.trim().toLowerCase();
  const showSpecPill = entry.algorithm !== "SHA1" || period !== 30;

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    let ok: boolean;
    const copiedCode = entry.code;
    try {
      await navigator.clipboard.writeText(copiedCode);
      ok = true;
    } catch {
      ok = false;
    }

    setCopyState(ok ? "copied" : "failed");
    let msg = ok ? `Copied code for ${displayName}` : "Copy failed";
    if (msg === lastLiveAnnouncement) {
      msg += "\u00A0";
    }
    lastLiveAnnouncement = msg;
    setLiveStatus(msg);

    if (ok) {
      onCopySuccess?.(displayName);
      void invoke("schedule_clipboard_clear", { code: copiedCode }).catch(() => undefined);
    } else {
      onCopyError?.();
    }

    timerRef.current = window.setTimeout(() => {
      setCopyState("idle");
      setLiveStatus("");
    }, 1800);
  }

  return (
    <article className={`account-card account-card--${urgency}`} data-tone={tone}>
      <div className="account-top">
        <div className={`account-avatar tone-${tone}`} aria-hidden="true">
          {monogram}
        </div>

        <div className="account-meta">
          <div className="account-name-line">
            <strong title={displayName}>{displayName}</strong>
            {showIssuerBadge && <span className="issuer-chip">{entry.issuer}</span>}
          </div>
          <span className="account-subtitle" title={entry.account}>
            {entry.account}
          </span>
        </div>

        <div className="card-actions">
          <button
            type="button"
            className="quiet-button"
            onClick={() => onRename(entry)}
            aria-label={`Rename ${displayName}`}
            title="Rename account"
          >
            <Pencil size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="quiet-button quiet-button--danger"
            onClick={() => onRequestDelete(entry)}
            aria-label={`Remove ${displayName}`}
            title="Remove account"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="code-row">
        <div className="copy-control">
          <button
            type="button"
            className="otp-copy-trigger"
            onClick={handleCopy}
            data-copied={copyState === "copied" ? "" : undefined}
            data-failed={copyState === "failed" ? "" : undefined}
            aria-label={`Copy verification code ${formatOtpCode(entry.code)} for ${displayName}`}
          >
            <span className="otp-digits">{formatOtpCode(entry.code)}</span>
            <span className="copy-pill" aria-hidden="true">
              {copyState === "copied" ? (
                <>
                  <Check size={14} />
                  <span>Copied</span>
                </>
              ) : copyState === "failed" ? (
                <span>Copy failed</span>
              ) : (
                <>
                  <Copy size={14} />
                  <span>Copy</span>
                </>
              )}
            </span>
          </button>
          <span className="visually-hidden" role="status" aria-live="polite">
            {liveStatus}
          </span>
        </div>

        <ProgressRing
          remaining={entry.remaining}
          period={period}
          label={`${displayName} code countdown`}
        />
      </div>

      <div className="card-footer">
        <span className={`expiry-text expiry-text--${urgency}`}>
          {urgency === "urgent"
            ? `Expiring in ${entry.remaining}s`
            : `Refreshes in ${entry.remaining}s`}
        </span>
        {showSpecPill && (
          <span className="spec-pill">
            {entry.algorithm} · {period}s
          </span>
        )}
      </div>

      <div className="card-progress-bar" aria-hidden="true">
        <div
          className={`card-progress-fill card-progress-fill--${urgency}`}
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </article>
  );
}
