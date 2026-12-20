// WebAuthn (passkey) helpers: a secp256r1 signer for the vault's Hybrid mode.

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

export interface StoredPasskey {
  credentialId: string; // base64url
  publicKey: Uint8Array; // SEC-1 uncompressed, 65 bytes
}

export interface WebAuthnAssertion {
  authenticator_data: Uint8Array;
  client_data_json: Uint8Array;
  signature: Uint8Array; // r || s, low-S
}

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window && Boolean(navigator.credentials);
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Creates an ES256 passkey on this device and returns its public key. */
export async function createPasskey(): Promise<StoredPasskey> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "Bastione", id: window.location.hostname },
      user: {
        id: crypto.getRandomValues(new Uint8Array(16)),
        name: "bastione-approver",
        displayName: "Bastione treasury approver",
      },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { userVerification: "preferred", residentKey: "preferred" },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("Passkey creation was cancelled.");

  const response = cred.response as AuthenticatorAttestationResponse;
  const spki = response.getPublicKey?.();
  if (!spki) throw new Error("This authenticator did not return a public key.");
  // The uncompressed EC point is the last 65 bytes of the SPKI structure.
  const publicKey = new Uint8Array(spki).slice(-65);
  if (publicKey.length !== 65 || publicKey[0] !== 0x04) {
    throw new Error("Unexpected passkey public key format (need P-256, uncompressed).");
  }
  return { credentialId: b64url(new Uint8Array(cred.rawId)), publicKey };
}

/** Converts a DER ECDSA signature to 64-byte r||s with s in the low half. */
function derToLowS(der: Uint8Array): Uint8Array {
  let offset = 2;
  if (der[1] & 0x80) offset += der[1] & 0x7f;
  const readInt = () => {
    if (der[offset] !== 0x02) throw new Error("Malformed passkey signature.");
    const len = der[offset + 1];
    const value = der.slice(offset + 2, offset + 2 + len);
    offset += 2 + len;
    return BigInt("0x" + Array.from(value, (b) => b.toString(16).padStart(2, "0")).join(""));
  };
  const r = readInt();
  let s = readInt();
  if (s > P256_N / 2n) s = P256_N - s;
  const out = new Uint8Array(64);
  const put = (v: bigint, at: number) => {
    const hex = v.toString(16).padStart(64, "0");
    for (let i = 0; i < 32; i++) out[at + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  };
  put(r, 0);
  put(s, 32);
  return out;
}

/** Asks the passkey to sign `challenge` (the vault's 32-byte action digest). */
export async function signWithPasskey(
  passkey: StoredPasskey,
  challenge: Uint8Array,
): Promise<WebAuthnAssertion> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: challenge as BufferSource,
      allowCredentials: [{ type: "public-key", id: fromB64url(passkey.credentialId) as BufferSource }],
      userVerification: "preferred",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("Passkey approval was cancelled.");
  const response = cred.response as AuthenticatorAssertionResponse;
  return {
    authenticator_data: new Uint8Array(response.authenticatorData),
    client_data_json: new Uint8Array(response.clientDataJSON),
    signature: derToLowS(new Uint8Array(response.signature)),
  };
}
