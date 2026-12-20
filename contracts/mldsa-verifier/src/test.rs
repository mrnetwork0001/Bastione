#![cfg(test)]

extern crate std;
use std::vec::Vec;

use crate::{MldsaVerifierContract, MldsaVerifierContractClient};
use ml_dsa::{MlDsa44, MlDsa65, MlDsa87, SigningKey};
use soroban_sdk::{Bytes, Env};

fn key65(seed: u8) -> SigningKey<MlDsa65> {
    SigningKey::<MlDsa65>::from_seed(&[seed; 32].into())
}

fn pk65(sk: &SigningKey<MlDsa65>) -> Vec<u8> {
    sk.expanded_key().verifying_key().encode().as_slice().to_vec()
}

fn sign65(sk: &SigningKey<MlDsa65>, msg: &[u8], ctx: &[u8]) -> Vec<u8> {
    sk.expanded_key()
        .sign_deterministic(msg, ctx)
        .unwrap()
        .encode()
        .as_slice()
        .to_vec()
}

fn pk44(sk: &SigningKey<MlDsa44>) -> Vec<u8> {
    sk.expanded_key().verifying_key().encode().as_slice().to_vec()
}

fn sign44(sk: &SigningKey<MlDsa44>, msg: &[u8]) -> Vec<u8> {
    sk.expanded_key()
        .sign_deterministic(msg, &[])
        .unwrap()
        .encode()
        .as_slice()
        .to_vec()
}

fn pk87(sk: &SigningKey<MlDsa87>) -> Vec<u8> {
    sk.expanded_key().verifying_key().encode().as_slice().to_vec()
}

fn sign87(sk: &SigningKey<MlDsa87>, msg: &[u8]) -> Vec<u8> {
    sk.expanded_key()
        .sign_deterministic(msg, &[])
        .unwrap()
        .encode()
        .as_slice()
        .to_vec()
}

#[test]
fn reports_default_algorithm_and_params() {
    let env = Env::default();
    let id = env.register(MldsaVerifierContract, ());
    let client = MldsaVerifierContractClient::new(&env, &id);

    assert_eq!(client.algorithm(), 65);
    assert_eq!(client.version(), 1);

    let p65 = client.params(&65);
    assert_eq!(p65.public_key_len, 1952);
    assert_eq!(p65.signature_len, 3309);

    let p44 = client.params(&44);
    assert_eq!(p44.public_key_len, 1312);
    assert_eq!(p44.signature_len, 2420);

    let p87 = client.params(&87);
    assert_eq!(p87.public_key_len, 2592);
    assert_eq!(p87.signature_len, 4627);
}

#[test]
fn verifies_valid_ml_dsa_65_signature() {
    let env = Env::default();
    let id = env.register(MldsaVerifierContract, ());
    let client = MldsaVerifierContractClient::new(&env, &id);

    let sk = key65(7);
    let msg = b"bastione root transfer";
    let pk = pk65(&sk);
    let sig = sign65(&sk, msg, b"");

    assert!(client.verify(
        &Bytes::from_slice(&env, msg),
        &Bytes::from_slice(&env, &pk),
        &Bytes::from_slice(&env, &sig),
    ));

    // verify_with_level with an explicit context string.
    let ctx = b"soroban-context";
    let sig_ctx = sign65(&sk, msg, ctx);
    assert!(client.verify_with_level(
        &65,
        &Bytes::from_slice(&env, msg),
        &Bytes::from_slice(&env, &pk),
        &Bytes::from_slice(&env, &sig_ctx),
        &Bytes::from_slice(&env, ctx),
    ));

    // verify_65 convenience entrypoint.
    assert!(client.verify_65(
        &Bytes::from_slice(&env, msg),
        &Bytes::from_slice(&env, &pk),
        &Bytes::from_slice(&env, &sig),
    ));
}

#[test]
fn rejects_tampered_payload_and_signature() {
    let env = Env::default();
    let id = env.register(MldsaVerifierContract, ());
    let client = MldsaVerifierContractClient::new(&env, &id);

    let sk = key65(9);
    let msg = b"pay 25 XLM";
    let pk = pk65(&sk);
    let sig = sign65(&sk, msg, b"");

    // Tampered payload -> host crypto trap -> try_verify is Err.
    assert!(client
        .try_verify(
            &Bytes::from_slice(&env, b"pay 25 XLM!"),
            &Bytes::from_slice(&env, &pk),
            &Bytes::from_slice(&env, &sig),
        )
        .is_err());

    // Tampered signature byte -> Err.
    let mut bad_sig = sig.clone();
    bad_sig[0] ^= 0xff;
    assert!(client
        .try_verify(
            &Bytes::from_slice(&env, msg),
            &Bytes::from_slice(&env, &pk),
            &Bytes::from_slice(&env, &bad_sig),
        )
        .is_err());

    // Wrong key -> Err.
    let other_pk = pk65(&key65(10));
    assert!(client
        .try_verify(
            &Bytes::from_slice(&env, msg),
            &Bytes::from_slice(&env, &other_pk),
            &Bytes::from_slice(&env, &sig),
        )
        .is_err());
}

#[test]
fn rejects_malformed_inputs() {
    let env = Env::default();
    let id = env.register(MldsaVerifierContract, ());
    let client = MldsaVerifierContractClient::new(&env, &id);

    // Wrong key length.
    assert!(client
        .try_verify(
            &Bytes::from_slice(&env, b"msg"),
            &Bytes::from_slice(&env, &[0u8; 10]),
            &Bytes::from_slice(&env, &[0u8; 3309]),
        )
        .is_err());

    // Wrong signature length.
    assert!(client
        .try_verify(
            &Bytes::from_slice(&env, b"msg"),
            &Bytes::from_slice(&env, &[0u8; 1952]),
            &Bytes::from_slice(&env, &[0u8; 10]),
        )
        .is_err());

    // Unsupported level.
    assert!(client
        .try_verify_with_level(
            &99,
            &Bytes::from_slice(&env, b"msg"),
            &Bytes::from_slice(&env, &[0u8; 1952]),
            &Bytes::from_slice(&env, &[0u8; 3309]),
            &Bytes::new(&env),
        )
        .is_err());

    // Context too long (256 bytes).
    assert!(client
        .try_verify_with_level(
            &65,
            &Bytes::from_slice(&env, b"msg"),
            &Bytes::from_slice(&env, &[0u8; 1952]),
            &Bytes::from_slice(&env, &[0u8; 3309]),
            &Bytes::from_slice(&env, &[1u8; 256]),
        )
        .is_err());

    // Unsupported level in params().
    assert!(client.try_params(&12).is_err());
}

#[test]
fn supports_levels_44_and_87() {
    let env = Env::default();
    let id = env.register(MldsaVerifierContract, ());
    let client = MldsaVerifierContractClient::new(&env, &id);

    let msg = b"multi-level";

    let sk44 = SigningKey::<MlDsa44>::from_seed(&[4u8; 32].into());
    let pk44 = pk44(&sk44);
    let sig44 = sign44(&sk44, msg);
    assert!(client.verify_with_level(
        &44,
        &Bytes::from_slice(&env, msg),
        &Bytes::from_slice(&env, &pk44),
        &Bytes::from_slice(&env, &sig44),
        &Bytes::new(&env),
    ));

    let sk87 = SigningKey::<MlDsa87>::from_seed(&[8u8; 32].into());
    let pk87 = pk87(&sk87);
    let sig87 = sign87(&sk87, msg);
    assert!(client.verify_with_level(
        &87,
        &Bytes::from_slice(&env, msg),
        &Bytes::from_slice(&env, &pk87),
        &Bytes::from_slice(&env, &sig87),
        &Bytes::new(&env),
    ));
}
