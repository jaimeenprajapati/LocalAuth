use crate::vault::Account;
use base32::Alphabet;
use hmac::{Hmac, Mac};
use serde::Serialize;
use sha1::Sha1;
use sha2::{Sha256, Sha512};
use std::time::{SystemTime, UNIX_EPOCH};
use url::Url;
use uuid::Uuid;

#[derive(Serialize)]
pub struct CodeEntry {
    pub id: String,
    pub issuer: String,
    pub account: String,
    pub name: String,
    pub code: String,
    pub remaining: u64,
    pub period: u64,
    pub algorithm: String,
}

fn hmac_bytes(algorithm: &str, secret: &[u8], counter: &[u8]) -> Result<Vec<u8>, String> {
    match algorithm {
        "SHA1" => {
            let mut mac =
                Hmac::<Sha1>::new_from_slice(secret).map_err(|_| "Invalid TOTP secret.")?;
            mac.update(counter);
            Ok(mac.finalize().into_bytes().to_vec())
        }
        "SHA256" => {
            let mut mac =
                Hmac::<Sha256>::new_from_slice(secret).map_err(|_| "Invalid TOTP secret.")?;
            mac.update(counter);
            Ok(mac.finalize().into_bytes().to_vec())
        }
        "SHA512" => {
            let mut mac =
                Hmac::<Sha512>::new_from_slice(secret).map_err(|_| "Invalid TOTP secret.")?;
            mac.update(counter);
            Ok(mac.finalize().into_bytes().to_vec())
        }
        _ => Err("Unsupported TOTP algorithm.".into()),
    }
}

pub fn code(account: &Account, unix_time: u64) -> Result<String, String> {
    if account.period == 0 || account.digits != 6 {
        return Err("Only six-digit TOTP with a positive period is supported.".into());
    }
    let normalized = account.secret.trim().replace(' ', "").to_ascii_uppercase();
    let secret = base32::decode(
        Alphabet::Rfc4648 { padding: false },
        normalized.trim_end_matches('='),
    )
    .ok_or("The QR code contains an invalid Base32 secret.")?;
    let counter = (unix_time / account.period).to_be_bytes();
    let digest = hmac_bytes(&account.algorithm, &secret, &counter)?;
    let offset = (digest[digest.len() - 1] & 0x0f) as usize;
    let binary = ((digest[offset] & 0x7f) as u32) << 24
        | (digest[offset + 1] as u32) << 16
        | (digest[offset + 2] as u32) << 8
        | digest[offset + 3] as u32;
    Ok(format!("{:06}", binary % 1_000_000))
}

pub fn generate_entry(account: &Account) -> Result<CodeEntry, String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "System clock is before Unix epoch.")?
        .as_secs();
    Ok(CodeEntry {
        id: account.id.clone(),
        issuer: account.issuer.clone(),
        account: account.account.clone(),
        name: if account.name.trim().is_empty() {
            account.issuer.clone()
        } else {
            account.name.clone()
        },
        code: code(account, now)?,
        remaining: account.period - (now % account.period),
        period: account.period,
        algorithm: account.algorithm.clone(),
    })
}

pub fn parse_provisioning_uri(input: &str) -> Result<Account, String> {
    let url = Url::parse(input.trim()).map_err(|_| "QR code is not a valid provisioning URI.")?;
    if url.scheme() != "otpauth" || url.host_str() != Some("totp") {
        return Err("This QR code is not a TOTP provisioning QR code.".into());
    }
    let label = url.path().trim_start_matches('/');
    let decoded_label = percent_decode(label);
    let mut parts = decoded_label.splitn(2, ':');
    let label_issuer = parts.next().unwrap_or("").trim();
    let label_account = parts.next().unwrap_or(label_issuer).trim();
    let query: std::collections::HashMap<String, String> = url
        .query_pairs()
        .map(|(k, v)| (k.to_ascii_lowercase(), v.into_owned()))
        .collect();

    let secret = query
        .get("secret")
        .ok_or("The provisioning URI does not contain a secret.")?
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect::<String>()
        .to_ascii_uppercase();
    let raw = base32::decode(
        Alphabet::Rfc4648 { padding: false },
        secret.trim_end_matches('='),
    )
    .ok_or("The provisioning URI contains an invalid Base32 secret.")?;
    if raw.len() < 10 {
        return Err("The TOTP secret is unexpectedly short.".into());
    }

    let issuer = query
        .get("issuer")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| label_issuer.to_string());
    let account = if label_account.is_empty() {
        "Account".to_string()
    } else {
        label_account.to_string()
    };
    let algorithm = query
        .get("algorithm")
        .map(|s| s.to_ascii_uppercase())
        .unwrap_or_else(|| "SHA1".into());
    if !["SHA1", "SHA256", "SHA512"].contains(&algorithm.as_str()) {
        return Err("Unsupported TOTP hash algorithm.".into());
    }
    let digits = query
        .get("digits")
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(6);
    if digits != 6 {
        return Err("This version supports six-digit OTP codes only.".into());
    }
    let period = query
        .get("period")
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(30);
    if period == 0 || period > 300 {
        return Err("Invalid TOTP period.".into());
    }

    let name = if issuer.is_empty() {
        account.clone()
    } else {
        issuer.clone()
    };
    Ok(Account {
        id: Uuid::new_v4().to_string(),
        issuer,
        account,
        name,
        secret,
        algorithm,
        digits,
        period,
    })
}

fn percent_decode(input: &str) -> String {
    let mut bytes = Vec::new();
    let raw = input.as_bytes();
    let mut i = 0;
    while i < raw.len() {
        if raw[i] == b'%' && i + 2 < raw.len() {
            if let Ok(hex) =
                u8::from_str_radix(std::str::from_utf8(&raw[i + 1..i + 3]).unwrap_or(""), 16)
            {
                bytes.push(hex);
                i += 3;
                continue;
            }
        }
        bytes.push(raw[i]);
        i += 1;
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rfc_6238_sha1_six_digit_vector_at_59_seconds() {
        let account = Account {
            id: "test".into(),
            issuer: "Test".into(),
            account: "RFC vector".into(),
            name: "Test".into(),
            secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ".into(),
            algorithm: "SHA1".into(),
            digits: 6,
            period: 30,
        };
        assert_eq!(code(&account, 59).unwrap(), "287082");
    }

    #[test]
    fn code_changes_on_the_next_time_step() {
        let account = Account {
            id: "test".into(),
            issuer: "Test".into(),
            account: "RFC vector".into(),
            name: "Test".into(),
            secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ".into(),
            algorithm: "SHA1".into(),
            digits: 6,
            period: 30,
        };
        assert_ne!(code(&account, 59).unwrap(), code(&account, 60).unwrap());
    }

    #[test]
    fn parse_provisioning_uri_decodes_labels_without_double_unescaping() {
        let parsed = parse_provisioning_uri(
            "otpauth://totp/My%20Service:user%2520@example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=My%20Service",
        )
        .unwrap();
        assert_eq!(parsed.issuer, "My Service");
        assert_eq!(parsed.account, "user%20@example.com");
    }
}
