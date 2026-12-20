import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { toHex } from "./util";

export const ML_DSA_65_PUBLIC_KEY_LEN = 1952;
export const ML_DSA_65_SIGNATURE_LEN = 3309;

export interface MlDsaKeypair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

/** One signature tagged with the on-chain index of the key that made it. */
export interface MlDsaSig {
  key_index: number;
  signature: Uint8Array;
}

/** Generates an ML-DSA-65 keypair in the browser (FIPS 204, NIST level 3). */
export function generateMlDsaKeypair(): MlDsaKeypair {
  return ml_dsa65.keygen(crypto.getRandomValues(new Uint8Array(32)));
}

export function mldsaPublicKeyFromSecret(secretKey: Uint8Array): Uint8Array {
  return ml_dsa65.getPublicKey(secretKey);
}

/** SHA-256 fingerprint of an ML-DSA-65 public key (hex). */
export function mldsaFingerprint(publicKey: Uint8Array): string {
  return toHex(sha256(publicKey));
}

/**
 * Signs `digest` with keys from `keyring` that belong to the on-chain key set
 * `onChainHashes` (hex fingerprints by key index). Returns `need` signatures
 * in increasing key-index order, as the vault requires.
 */
export function signWithKeyring(
  keyring: MlDsaKeypair[],
  onChainHashes: string[],
  need: number,
  digest: Uint8Array,
): MlDsaSig[] {
  const held = new Map(keyring.map((k) => [mldsaFingerprint(k.publicKey), k]));
  const sigs: MlDsaSig[] = [];
  for (let i = 0; i < onChainHashes.length && sigs.length < need; i++) {
    const key = held.get(onChainHashes[i]);
    if (key) sigs.push({ key_index: i, signature: ml_dsa65.sign(digest, key.secretKey) });
  }
  if (sigs.length < need) {
    throw new Error(
      `This browser holds ${sigs.length} of the ${need} ML-DSA-65 keys this action needs.`,
    );
  }
  return sigs;
}
