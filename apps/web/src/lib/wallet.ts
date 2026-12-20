// Optional browser-wallet connection for the vault's classical Ed25519 root.
//
// Varial (the Stellar wallet extension formerly published as Freighter) signs
// the transactions the root account authorizes: deploying vaults, Hybrid-mode
// root actions and Quantum Lock. ML-DSA-65 keys cannot live in it, since no
// Stellar wallet signs ML-DSA, and the agent key stays local because an agent
// signs unattended.
import {
  disconnect as varialDisconnect,
  getAddress,
  getNetworkDetails,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/varial-sdk";
import { NETWORK } from "../config";

export const WALLET_NAME = "Varial";

/** A transaction signer backed by the wallet. Shaped like a Keypair where the app needs it. */
export interface WalletSigner {
  readonly kind: "wallet";
  publicKey(): string;
  signTransaction: (
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ) => Promise<{ signedTxXdr: string; signerAddress?: string }>;
}

function fail(error: unknown, fallback: string): never {
  const message =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
        ? String((error as { message: unknown }).message)
        : fallback;
  throw new Error(message || fallback);
}

function makeSigner(address: string): WalletSigner {
  return {
    kind: "wallet",
    publicKey: () => address,
    signTransaction: async (xdr, opts) => {
      const res = await signTransaction(xdr, {
        networkPassphrase: opts?.networkPassphrase ?? NETWORK.passphrase,
        address,
      });
      if (res.error) fail(res.error, `${WALLET_NAME} did not sign the transaction.`);
      return { signedTxXdr: res.signedTxXdr, signerAddress: res.signerAddress };
    },
  };
}

export async function walletInstalled(): Promise<boolean> {
  try {
    const res = await isConnected();
    return Boolean(res.isConnected) && !res.error;
  } catch {
    return false;
  }
}

async function requireTestnet() {
  const net = await getNetworkDetails();
  if (net.error) fail(net.error, `Could not read the network from ${WALLET_NAME}.`);
  if (net.networkPassphrase !== NETWORK.passphrase) {
    throw new Error(`${WALLET_NAME} is on "${net.network}". Switch it to ${NETWORK.name} and connect again.`);
  }
}

/** Asks the user to share an account, and checks the wallet is on this app's network. */
export async function connectWallet(): Promise<WalletSigner> {
  if (!(await walletInstalled())) {
    throw new Error(`${WALLET_NAME} was not found. Install the extension, or keep using the built-in demo key.`);
  }
  const access = await requestAccess();
  if (access.error || !access.address) fail(access.error, `${WALLET_NAME} did not share an account.`);
  await requireTestnet();
  return makeSigner(access.address);
}

/** Restores an earlier connection without a prompt, if the site is still allowed. */
export async function restoreWallet(): Promise<WalletSigner | null> {
  try {
    if (!(await walletInstalled())) return null;
    const allowed = await isAllowed();
    if (!allowed.isAllowed) return null;
    const res = await getAddress();
    if (res.error || !res.address) return null;
    await requireTestnet();
    return makeSigner(res.address);
  } catch {
    return null;
  }
}

export async function disconnectWallet(): Promise<void> {
  try {
    await varialDisconnect();
  } catch {
    /* the app forgets the wallet either way */
  }
}
