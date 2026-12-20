import { sha256 } from "@noble/hashes/sha2.js";

/**
 * Canonical signed-action digests. These MUST match `contracts/bastione-vault`:
 *
 *   sha256(utf8("bastione:v1|" + action + "|" + vault + "|" + args... + "|" + nonce))
 *
 * The vault exposes a `*_digest` view for each action that returns the same
 * 32 bytes. Byte arguments (keys) enter the digest as the lowercase hex of
 * their SHA-256 hash.
 */

const encoder = new TextEncoder();
type Nonce = bigint | number;

function digestOf(parts: string[]): Uint8Array {
  return sha256(encoder.encode(parts.join("|")));
}

export function hexOf(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

/** Lowercase hex of sha256(bytes): how a key is named inside a digest. */
export function keyHashHex(key: Uint8Array): string {
  return hexOf(sha256(key));
}

export interface CategoryInput {
  name: string;
  limit: bigint;
}

function transfer(action: string, vault: string, token: string, to: string, amount: bigint, nonce: Nonce) {
  return digestOf(["bastione:v1", action, vault, token, to, amount.toString(), nonce.toString()]);
}

export function rootTransferDigest(vault: string, token: string, to: string, amount: bigint, nonce: Nonce) {
  return transfer("root_transfer", vault, token, to, amount, nonce);
}

export function passkeyTransferDigest(vault: string, token: string, to: string, amount: bigint, nonce: Nonce) {
  return transfer("passkey_transfer", vault, token, to, amount, nonce);
}

export function addAgentDigest(
  vault: string,
  agent: string,
  dailyLimit: bigint,
  perTxLimit: bigint,
  allowlist: string[],
  validUntil: bigint | number,
  categories: CategoryInput[],
  nonce: Nonce,
) {
  return digestOf([
    "bastione:v1",
    "add_agent",
    vault,
    agent,
    dailyLimit.toString(),
    perTxLimit.toString(),
    allowlist.join(","),
    validUntil.toString(),
    categories.map((c) => `${c.name}:${c.limit.toString()}`).join(","),
    nonce.toString(),
  ]);
}

export function revokeAgentDigest(vault: string, agent: string, nonce: Nonce) {
  return digestOf(["bastione:v1", "revoke_agent", vault, agent, nonce.toString()]);
}

export function addRootKeyDigest(vault: string, publicKey: Uint8Array, nonce: Nonce) {
  return digestOf(["bastione:v1", "add_root_key", vault, keyHashHex(publicKey), nonce.toString()]);
}

export function setRootThresholdDigest(vault: string, threshold: number, nonce: Nonce) {
  return digestOf(["bastione:v1", "set_root_threshold", vault, String(threshold), nonce.toString()]);
}

export function setGuardiansDigest(vault: string, guardianKeys: Uint8Array[], threshold: number, nonce: Nonce) {
  return digestOf([
    "bastione:v1",
    "set_guardians",
    vault,
    guardianKeys.map(keyHashHex).join(","),
    String(threshold),
    nonce.toString(),
  ]);
}

export function setPasskeyDigest(vault: string, passkeyPublicKey: Uint8Array, nonce: Nonce) {
  return digestOf(["bastione:v1", "set_passkey", vault, keyHashHex(passkeyPublicKey), nonce.toString()]);
}

export function freezeDigest(vault: string, nonce: Nonce) {
  return digestOf(["bastione:v1", "freeze", vault, nonce.toString()]);
}

export function unfreezeDigest(vault: string, nonce: Nonce) {
  return digestOf(["bastione:v1", "unfreeze", vault, nonce.toString()]);
}

export function guardianRecoverDigest(vault: string, newRootKey: Uint8Array, nonce: Nonce) {
  return digestOf(["bastione:v1", "guardian_recover", vault, keyHashHex(newRootKey), nonce.toString()]);
}

/**
 * Receipt hash for an x402-style payment: commits to the exact payment
 * request the agent is answering.
 */
export function receiptHash(request: {
  resource: string;
  payTo: string;
  asset: string;
  amount: string;
  nonce: string;
}): Uint8Array {
  return digestOf([
    "bastione:x402:v1",
    request.resource,
    request.payTo,
    request.asset,
    request.amount,
    request.nonce,
  ]);
}

/** Unpadded base64url, as WebAuthn encodes a challenge in clientDataJSON. */
export function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
