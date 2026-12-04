export type AvatarTone = "emerald" | "sky" | "indigo" | "amber" | "rose" | "violet";

const AVATAR_TONES: AvatarTone[] = ["emerald", "sky", "indigo", "amber", "rose", "violet"];

export function errorText(err: unknown): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return "Something went wrong. Please try again.";
}

export function getAvatarTone(label: string): AvatarTone {
  const input = label.trim().toLowerCase() || "localauth";
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function getMonogram(label: string): string {
  const cleaned = label.trim();
  if (!cleaned) return "?";
  const words = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function formatOtpCode(code: string): string {
  const digits = code.replace(/\s+/g, "");
  if (digits.length === 6) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  return digits;
}

export function getUrgency(remaining: number, period: number): "normal" | "warning" | "urgent" {
  const safePeriod = period > 0 ? period : 30;
  if (remaining <= 5) return "urgent";
  if (remaining <= Math.min(10, Math.floor(safePeriod / 3))) return "warning";
  return "normal";
}

export function buildOtpAuthUri(params: {
  issuer: string;
  account: string;
  secret: string;
  algorithm: "SHA1" | "SHA256" | "SHA512";
  period: number;
}): string {
  const issuer = params.issuer.trim();
  const account = params.account.trim() || "Account";
  const secret = params.secret.replace(/\s+/g, "").toUpperCase();
  const label = issuer
    ? `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`
    : encodeURIComponent(account);
  const search = new URLSearchParams({
    secret,
    algorithm: params.algorithm,
    digits: "6",
    period: String(params.period),
  });
  if (issuer) {
    search.set("issuer", issuer);
  }
  return `otpauth://totp/${label}?${search.toString()}`;
}
