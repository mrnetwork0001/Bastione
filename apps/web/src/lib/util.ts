// Small encoding, formatting and error-decoding helpers.

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function shortAddress(addr: string, head = 6, tail = 6): string {
  if (!addr || addr.length <= head + tail + 1) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function shortHash(hex: string, len = 10): string {
  return hex.length > len ? `${hex.slice(0, len)}…` : hex;
}

export function formatXlm(stroops: bigint | number | string, decimals = 2): string {
  return (Number(stroops) / 1e7).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export function xlmToStroops(xlm: number): bigint {
  return BigInt(Math.round(xlm * 1e7));
}

// ---------------------------------------------------------------------------
// Contract error decoding
// ---------------------------------------------------------------------------

export type ErrorTable = Record<number, { name: string; hint: string }>;

/** Mirror of `VaultError` in contracts/bastione-vault. */
export const VAULT_ERRORS: ErrorTable = {
  1: { name: "InvalidMldsaKeyLength", hint: "An ML-DSA-65 public key must be 1952 bytes." },
  2: { name: "InvalidEd25519Root", hint: "The Ed25519 root is not a valid G-account." },
  3: { name: "QuantumLocked", hint: "The vault is quantum-locked: classical signers (Ed25519, passkey) are revoked." },
  4: { name: "AlreadyQuantumLocked", hint: "The vault is already quantum-locked." },
  5: { name: "InvalidMldsaSignature", hint: "An ML-DSA-65 signature did not verify (wrong key, changed arguments, or a used nonce)." },
  6: { name: "InvalidAmount", hint: "The amount must be greater than zero." },
  7: { name: "PolicyCallFailed", hint: "The policy contract call failed." },
  8: { name: "TooManyAgents", hint: "The vault has reached its maximum number of agents." },
  10: { name: "PolicyNotFound", hint: "No spending policy is set for this agent." },
  11: { name: "AgentRevoked", hint: "This agent has been revoked." },
  12: { name: "ExceedsPerTxLimit", hint: "The amount is above the per-transaction cap." },
  13: { name: "ExceedsDailyLimit", hint: "The amount is above what is left of the rolling 24h cap." },
  14: { name: "RecipientNotAllowed", hint: "The recipient is not on the agent's allowlist." },
  15: { name: "PolicyInvalidAmount", hint: "The policy rejected the amount." },
  16: { name: "InvalidLimit", hint: "Limits must be positive and the per-tx cap no higher than the daily cap." },
  17: { name: "AllowlistTooLarge", hint: "The allowlist holds at most 64 recipients." },
  18: { name: "SessionExpired", hint: "The agent's session key has passed its expiry time." },
  19: { name: "CategoryNotAllowed", hint: "The agent has no budget for this spending category." },
  20: { name: "ExceedsCategoryBudget", hint: "The amount is above what is left of this category's budget." },
  21: { name: "InvalidExpiry", hint: "The session expiry must be in the future." },
  22: { name: "TooManyCategories", hint: "A policy holds at most 16 category budgets." },
  30: { name: "ThresholdNotMet", hint: "Not enough distinct ML-DSA-65 keys signed this action." },
  31: { name: "InvalidThreshold", hint: "The threshold must be between 1 and the number of keys." },
  32: { name: "TooManyKeys", hint: "The key set is full (5 keys)." },
  33: { name: "DuplicateKey", hint: "That key is already in the set." },
  34: { name: "UnknownKeyIndex", hint: "A signature names a key index the vault does not have." },
  35: { name: "SignaturesNotSorted", hint: "Signatures must come from distinct keys, in increasing key-index order." },
  36: { name: "Frozen", hint: "The vault is frozen by its guardians; nothing can move." },
  37: { name: "NotFrozen", hint: "The vault is not frozen." },
  38: { name: "NoGuardians", hint: "The vault has no guardians." },
  40: { name: "NoPasskey", hint: "No passkey is registered on this vault." },
  41: { name: "InvalidWebAuthn", hint: "The passkey assertion does not match this action (wrong challenge or missing user presence)." },
  42: { name: "ReceiptAlreadyRecorded", hint: "This payment receipt is already recorded; it cannot be paid twice." },
};

/** Mirror of `FactoryError` in contracts/bastione-factory. */
export const FACTORY_ERRORS: ErrorTable = {
  1: { name: "NoWasmHash", hint: "The factory has no vault WASM published." },
  4: { name: "NotAdmin", hint: "The caller is not a fleet admin." },
  5: { name: "GovernanceRequired", hint: "This factory is governed: upgrades need a proposal, approvals and the timelock." },
  6: { name: "InvalidGovernance", hint: "Invalid admin list or threshold." },
  7: { name: "ProposalPending", hint: "An upgrade proposal is already pending." },
  8: { name: "NoProposal", hint: "There is no pending upgrade proposal." },
  9: { name: "AlreadyApproved", hint: "This admin has already approved the proposal." },
  10: { name: "NotEnoughApprovals", hint: "The proposal has not reached the approval threshold." },
  11: { name: "TimelockNotElapsed", hint: "The timelock has not passed yet." },
  12: { name: "NotAVault", hint: "That address was not deployed by this factory." },
  13: { name: "AlreadyCanary", hint: "That vault is already on the canary channel." },
};

export const REGISTRY_ERRORS: ErrorTable = {
  1: { name: "NotABastioneVault", hint: "That address was not deployed by the trusted factory." },
  2: { name: "VaultUnreadable", hint: "The vault's status could not be read." },
};

export interface DecodedError {
  code: number | null;
  name: string;
  hint: string;
  raw: string;
}

/** Extracts `Error(Contract, #N)` from Soroban / SDK errors and names it. */
export function decodeContractError(err: unknown, table: ErrorTable = VAULT_ERRORS): DecodedError {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : JSON.stringify(err);

  const m = raw.match(/Error\(Contract,\s*#(\d+)\)/);
  if (m) {
    const code = parseInt(m[1], 10);
    const known = table[code];
    return known
      ? { code, name: known.name, hint: known.hint, raw }
      : { code, name: `ContractError#${code}`, hint: "The contract reverted.", raw };
  }
  if (/Error\(Auth,/.test(raw)) {
    return { code: null, name: "AuthError", hint: "Authorization failed: the signing key is not the one this action requires.", raw };
  }
  if (/Error\(Crypto,/.test(raw)) {
    return { code: null, name: "InvalidSignature", hint: "A signature failed verification in the host.", raw };
  }
  return { code: null, name: "TransactionError", hint: raw.split("\n")[0].slice(0, 240), raw };
}
