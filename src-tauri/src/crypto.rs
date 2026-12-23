use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use hmac::Hmac;
use pbkdf2::pbkdf2;
use serde::{Deserialize, Serialize};
use sha2::Sha256;

const PBKDF2_ITERATIONS: u32 = 210_000;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const ENVELOPE_VERSION: u8 = 1;
const E2EE_PREFIX: &str = "ennoia-e2ee:v1:";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncryptedEnvelope {
    pub version: u8,
    pub kdf: String,
    pub iterations: u32,
    pub salt_b64: String,
    pub nonce_b64: String,
    pub ciphertext_b64: String,
}

fn derive_key(passphrase: &str, salt: &[u8]) -> Result<[u8; KEY_LEN], String> {
    if passphrase.is_empty() {
        return Err("kata sandi enkripsi tidak boleh kosong".to_string());
    }
    let mut key = [0u8; KEY_LEN];
    pbkdf2::<Hmac<Sha256>>(passphrase.as_bytes(), salt, PBKDF2_ITERATIONS, &mut key)
        .map_err(|_| "gagal menurunkan kunci enkripsi".to_string())?;
    Ok(key)
}

/// Encrypts arbitrary UTF-8 plaintext (e.g. a JSON `SyncBundle` or note content) in native Rust
/// using **AES-256-GCM** with a 256-bit key derived via **PBKDF2-HMAC-SHA256 (210,000 rounds)**.
pub fn encrypt_payload(plaintext: &str, passphrase: &str) -> Result<EncryptedEnvelope, String> {
    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    getrandom::getrandom(&mut salt).map_err(|e| e.to_string())?;
    getrandom::getrandom(&mut nonce_bytes).map_err(|e| e.to_string())?;

    let key = derive_key(passphrase, &salt)?;
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|e| e.to_string())?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|_| "gagal mengenkripsi data".to_string())?;

    Ok(EncryptedEnvelope {
        version: ENVELOPE_VERSION,
        kdf: "PBKDF2-HMAC-SHA256".to_string(),
        iterations: PBKDF2_ITERATIONS,
        salt_b64: STANDARD.encode(salt),
        nonce_b64: STANDARD.encode(nonce_bytes),
        ciphertext_b64: STANDARD.encode(ciphertext),
    })
}

/// Decrypts an `EncryptedEnvelope` back into verified UTF-8 plaintext using AES-256-GCM.
/// Fails immediately if the passphrase is wrong or if a single bit of ciphertext was tampered with.
pub fn decrypt_payload(envelope: &EncryptedEnvelope, passphrase: &str) -> Result<String, String> {
    if envelope.version != ENVELOPE_VERSION {
        return Err(format!("versi enkripsi tidak didukung: {}", envelope.version));
    }
    let salt = STANDARD
        .decode(&envelope.salt_b64)
        .map_err(|_| "format salt tidak valid".to_string())?;
    let nonce_bytes = STANDARD
        .decode(&envelope.nonce_b64)
        .map_err(|_| "format nonce tidak valid".to_string())?;
    if nonce_bytes.len() != NONCE_LEN {
        return Err("panjang nonce AES-GCM tidak valid".to_string());
    }
    let ciphertext = STANDARD
        .decode(&envelope.ciphertext_b64)
        .map_err(|_| "format ciphertext tidak valid".to_string())?;

    let mut key = [0u8; KEY_LEN];
    let rounds = envelope.iterations.max(10_000);
    if passphrase.is_empty() {
        return Err("kata sandi enkripsi tidak boleh kosong".to_string());
    }
    pbkdf2::<Hmac<Sha256>>(passphrase.as_bytes(), &salt, rounds, &mut key)
        .map_err(|_| "gagal menurunkan kunci dekripsi".to_string())?;

    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|e| e.to_string())?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let plain_bytes = cipher
        .decrypt(nonce, ciphertext.as_slice())
        .map_err(|_| "kata sandi enkripsi salah atau data rusak".to_string())?;

    String::from_utf8(plain_bytes).map_err(|_| "hasil dekripsi bukan teks UTF-8 yang valid".to_string())
}

/// Compact single-string E2EE token (`ennoia-e2ee:v1:<base64-json>`) ideal for encrypting
/// individual block contents or cloud sync payloads end-to-end before leaving the device.
pub fn seal_compact(plaintext: &str, passphrase: &str) -> Result<String, String> {
    let env = encrypt_payload(plaintext, passphrase)?;
    let json = serde_json::to_vec(&env).map_err(|e| e.to_string())?;
    Ok(format!("{E2EE_PREFIX}{}", STANDARD.encode(json)))
}

pub fn open_compact(token: &str, passphrase: &str) -> Result<String, String> {
    let Some(b64) = token.trim().strip_prefix(E2EE_PREFIX) else {
        return Err("bukan paket terenkripsi Ennoia E2EE yang valid".to_string());
    };
    let json_bytes = STANDARD
        .decode(b64)
        .map_err(|_| "format paket E2EE tidak valid".to_string())?;
    let env: EncryptedEnvelope =
        serde_json::from_slice(&json_bytes).map_err(|_| "metadata E2EE rusak".to_string())?;
    decrypt_payload(&env, passphrase)
}

#[cfg_attr(not(test), allow(dead_code))]
pub fn is_sealed_compact(value: &str) -> bool {
    value.trim_start().starts_with(E2EE_PREFIX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aes_256_gcm_roundtrip_and_tamper_rejection() {
        let secret = "Catatan rahasia Quantum Computing α|0⟩ + β|1⟩";
        let sealed = seal_compact(secret, "kunci-kuat-2026").unwrap();
        assert!(is_sealed_compact(&sealed));
        assert!(!sealed.contains("Quantum"));

        let opened = open_compact(&sealed, "kunci-kuat-2026").unwrap();
        assert_eq!(opened, secret);

        // Wrong passphrase must fail authentication tag check
        assert!(open_compact(&sealed, "salah-sandi").is_err());
    }
}
