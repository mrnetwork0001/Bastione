#![no_std]

//! # Bastione ML-DSA Verifier
//!
//! Standalone, reusable FIPS 204 ML-DSA external verifier for Soroban (Stellar
//! Protocol 30 / CAP-0087). Wraps the native Stellar Core host functions
//! `ml_dsa_44_verify`, `ml_dsa_65_verify` and `ml_dsa_87_verify`.
//!
//! ## ABI compatibility
//! `verify(signature_payload, key_data, sig_data) -> bool` matches the
//! OpenZeppelin `Verifier` interface used by `stellar-accounts` smart accounts,
//! so any OZ v0.8 smart account can plug this verifier in as its post-quantum
//! signature backend.
//!
//! ## Revert semantics
//! The Soroban host crypto functions trap when a signature is invalid. This
//! contract therefore returns `true` for a valid signature and reverts on an
//! invalid one. Contracts that need non-reverting behaviour (for example the
//! Bastione vault) call this contract through `try_invoke_contract` and map a
//! trap to their own error.
//!
//! ## Sizes (FIPS 204, encoded)
//! | Level | Public key | Signature |
//! |-------|------------|-----------|
//! | 44    | 1312 B     | 2420 B    |
//! | 65    | 1952 B     | 3309 B    |
//! | 87    | 2592 B     | 4627 B    |

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Bytes, BytesN, Env, Symbol};

pub const LEVEL_44: u32 = 44;
pub const LEVEL_65: u32 = 65;
pub const LEVEL_87: u32 = 87;

pub const PK_LEN_44: u32 = 1312;
pub const SIG_LEN_44: u32 = 2420;
pub const PK_LEN_65: u32 = 1952;
pub const SIG_LEN_65: u32 = 3309;
pub const PK_LEN_87: u32 = 2592;
pub const SIG_LEN_87: u32 = 4627;

pub const MAX_CONTEXT_LEN: u32 = 255;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VerifierError {
    UnsupportedLevel = 1,
    InvalidKeyLength = 2,
    InvalidSignatureLength = 3,
    ContextTooLong = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MlDsaParams {
    pub level: u32,
    pub public_key_len: u32,
    pub signature_len: u32,
}

#[contract]
pub struct MldsaVerifierContract;

#[contractimpl]
impl MldsaVerifierContract {
    /// Default algorithm: ML-DSA-65 (NIST security category 3).
    pub fn algorithm(_env: Env) -> u32 {
        LEVEL_65
    }

    pub fn version(_env: Env) -> u32 {
        1
    }

    /// Returns the encoded public-key and signature sizes for a security level.
    pub fn params(env: Env, level: u32) -> MlDsaParams {
        let (pk, sig) = match level {
            LEVEL_44 => (PK_LEN_44, SIG_LEN_44),
            LEVEL_65 => (PK_LEN_65, SIG_LEN_65),
            LEVEL_87 => (PK_LEN_87, SIG_LEN_87),
            _ => soroban_sdk::panic_with_error!(&env, VerifierError::UnsupportedLevel),
        };
        MlDsaParams {
            level,
            public_key_len: pk,
            signature_len: sig,
        }
    }

    /// OpenZeppelin `Verifier`-compatible entrypoint.
    ///
    /// Verifies an ML-DSA-65 signature over `signature_payload` with an empty
    /// context string. Returns `true` on success; reverts on an invalid
    /// signature, malformed key/signature, or wrong key/signature length.
    pub fn verify(env: Env, signature_payload: Bytes, key_data: Bytes, sig_data: Bytes) -> bool {
        Self::verify_with_level(
            env.clone(),
            LEVEL_65,
            signature_payload,
            key_data,
            sig_data,
            Bytes::new(&env),
        )
    }

    /// Verifies an ML-DSA signature for an explicit security level
    /// (`44`, `65` or `87`) and FIPS 204 context string (0..=255 bytes).
    ///
    /// Returns `true` on success; reverts on failure.
    pub fn verify_with_level(
        env: Env,
        level: u32,
        signature_payload: Bytes,
        key_data: Bytes,
        sig_data: Bytes,
        context: Bytes,
    ) -> bool {
        if context.len() > MAX_CONTEXT_LEN {
            soroban_sdk::panic_with_error!(&env, VerifierError::ContextTooLong);
        }
        match level {
            LEVEL_44 => {
                let pk = Self::key_44(&env, &key_data);
                let sig = Self::sig_44(&env, &sig_data);
                env.crypto()
                    .ml_dsa_44_verify(&pk, &signature_payload, &sig, &context);
            }
            LEVEL_65 => {
                let pk = Self::key_65(&env, &key_data);
                let sig = Self::sig_65(&env, &sig_data);
                env.crypto()
                    .ml_dsa_65_verify(&pk, &signature_payload, &sig, &context);
            }
            LEVEL_87 => {
                let pk = Self::key_87(&env, &key_data);
                let sig = Self::sig_87(&env, &sig_data);
                env.crypto()
                    .ml_dsa_87_verify(&pk, &signature_payload, &sig, &context);
            }
            _ => soroban_sdk::panic_with_error!(&env, VerifierError::UnsupportedLevel),
        }
        true
    }

    /// Convenience entrypoint that takes a `Symbol`-free level name for tooling.
    pub fn verify_65(
        env: Env,
        signature_payload: Bytes,
        key_data: Bytes,
        sig_data: Bytes,
    ) -> bool {
        Self::verify_with_level(
            env.clone(),
            LEVEL_65,
            signature_payload,
            key_data,
            sig_data,
            Bytes::new(&env),
        )
    }

    fn key_44(env: &Env, key_data: &Bytes) -> BytesN<1312> {
        BytesN::<1312>::try_from(key_data).unwrap_or_else(|_| {
            soroban_sdk::panic_with_error!(env, VerifierError::InvalidKeyLength)
        })
    }

    fn sig_44(env: &Env, sig_data: &Bytes) -> BytesN<2420> {
        BytesN::<2420>::try_from(sig_data).unwrap_or_else(|_| {
            soroban_sdk::panic_with_error!(env, VerifierError::InvalidSignatureLength)
        })
    }

    fn key_65(env: &Env, key_data: &Bytes) -> BytesN<1952> {
        BytesN::<1952>::try_from(key_data).unwrap_or_else(|_| {
            soroban_sdk::panic_with_error!(env, VerifierError::InvalidKeyLength)
        })
    }

    fn sig_65(env: &Env, sig_data: &Bytes) -> BytesN<3309> {
        BytesN::<3309>::try_from(sig_data).unwrap_or_else(|_| {
            soroban_sdk::panic_with_error!(env, VerifierError::InvalidSignatureLength)
        })
    }

    fn key_87(env: &Env, key_data: &Bytes) -> BytesN<2592> {
        BytesN::<2592>::try_from(key_data).unwrap_or_else(|_| {
            soroban_sdk::panic_with_error!(env, VerifierError::InvalidKeyLength)
        })
    }

    fn sig_87(env: &Env, sig_data: &Bytes) -> BytesN<4627> {
        BytesN::<4627>::try_from(sig_data).unwrap_or_else(|_| {
            soroban_sdk::panic_with_error!(env, VerifierError::InvalidSignatureLength)
        })
    }
}

/// Returns the fully qualified symbol used by callers invoking `verify`.
pub fn verify_symbol(env: &Env) -> Symbol {
    Symbol::new(env, "verify")
}

#[cfg(test)]
mod test;
