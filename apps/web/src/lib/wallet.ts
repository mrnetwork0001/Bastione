// Optional browser-wallet connection for the vault's classical Ed25519 root.
//
// A wallet extension (Varial, formerly published as Freighter, or xBull, Rabet
// or Hana) signs the transactions the root account authorizes: deploying vaults, Hybrid-mode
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

export type WalletId = "varial" | "xbull" | "rabet" | "hana";

export interface WalletInfo {
  id: WalletId;
  name: string;
  /** One line shown under the name in the wallet picker. */
  note: string;
  /** Where to get the extension when it is not detected. */
  installUrl: string;
}

export const WALLETS: WalletInfo[] = [
  { id: "varial", name: "Varial", note: "Stellar Development Foundation wallet, formerly Freighter", installUrl: "https://docs.varialwallet.com/" },
  { id: "xbull", name: "xBull", note: "Browser extension and web wallet", installUrl: "https://xbull.app/" },
  { id: "rabet", name: "Rabet", note: "Open-source browser extension", installUrl: "https://rabet.io/" },
  { id: "hana", name: "Hana", note: "Multi-chain browser extension", installUrl: "https://www.hanawallet.io/" },
];

export function walletInfo(id: WalletId): WalletInfo {
  return WALLETS.find((w) => w.id === id) ?? WALLETS[0];
}

/** A transaction signer backed by a wallet. Shaped like a Keypair where the app needs it. */
export interface WalletSigner {
  readonly kind: "wallet";
  readonly walletId: WalletId;
  readonly walletName: string;
  publicKey(): string;
  signTransaction: (
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ) => Promise<{ signedTxXdr: string; signerAddress?: string }>;
}

// The objects the other extensions inject into the page.
interface XBullApi {
  connect(perms: { canRequestPublicKey: boolean; canRequestSign: boolean }): Promise<unknown>;
  getPublicKey(): Promise<string>;
  signXDR(xdr: string, opts: { publicKey?: string; network?: string }): Promise<string>;
}
interface RabetApi {
  connect(): Promise<{ publicKey: string }>;
  sign(xdr: string, network: string): Promise<{ xdr: string }>;
  disconnect?: () => Promise<unknown>;
}
interface HanaApi {
  getPublicKey(): Promise<string>;
  signTransaction(args: { xdr: string; accountToSign?: string; networkPassphrase?: string }): Promise<string>;
}
type Injected = { xBullSDK?: XBullApi; rabet?: RabetApi; hanaWallet?: { stellar?: HanaApi } };
const injected = (): Injected => (typeof window === "undefined" ? {} : (window as unknown as Injected));

function fail(error: unknown, fallback: string): never {
  const message =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
        ? String((error as { message: unknown }).message)
        : fallback;
  throw new Error(message || fallback);
}

function signer(id: WalletId, address: string, sign: (xdr: string, passphrase: string) => Promise<string>): WalletSigner {
  const { name } = walletInfo(id);
  return {
    kind: "wallet",
    walletId: id,
    walletName: name,
    publicKey: () => address,
    signTransaction: async (xdr, opts) => {
      let signedTxXdr: string;
      try {
        signedTxXdr = await sign(xdr, opts?.networkPassphrase ?? NETWORK.passphrase);
      } catch (err) {
        fail(err, `${name} did not sign the transaction.`);
      }
      if (!signedTxXdr) fail(null, `${name} did not sign the transaction.`);
      return { signedTxXdr, signerAddress: address };
    },
  };
}

function varialSigner(address: string): WalletSigner {
  return signer("varial", address, async (xdr, networkPassphrase) => {
    const res = await signTransaction(xdr, { networkPassphrase, address });
    if (res.error) fail(res.error, "Varial did not sign the transaction.");
    return res.signedTxXdr;
  });
}

async function varialInstalled(): Promise<boolean> {
  try {
    const res = await isConnected();
    return Boolean(res.isConnected) && !res.error;
  } catch {
    return false;
  }
}

/** Which wallet extensions this browser has. Extensions inject late, so call this when the picker opens. */
export async function detectWallets(): Promise<Record<WalletId, boolean>> {
  const w = injected();
  return {
    varial: await varialInstalled(),
    xbull: Boolean(w.xBullSDK),
    rabet: Boolean(w.rabet),
    hana: Boolean(w.hanaWallet?.stellar),
  };
}

async function requireTestnet() {
  const net = await getNetworkDetails();
  if (net.error) fail(net.error, "Could not read the network from Varial.");
  if (net.networkPassphrase !== NETWORK.passphrase) {
    throw new Error(`Varial is on "${net.network}". Switch it to ${NETWORK.name} and connect again.`);
  }
}

/** Asks the chosen wallet to share an account. Only Varial reports its network, so only it is checked here. */
export async function connectWallet(id: WalletId): Promise<WalletSigner> {
  const { name } = walletInfo(id);
  const found = await detectWallets();
  if (!found[id]) throw new Error(`${name} was not detected in this browser. Install it, then reload this page.`);
  const w = injected();
  try {
    if (id === "varial") {
      const access = await requestAccess();
      if (access.error || !access.address) fail(access.error, "Varial did not share an account.");
      await requireTestnet();
      return varialSigner(access.address);
    }
    if (id === "xbull") {
      const api = w.xBullSDK!;
      await api.connect({ canRequestPublicKey: true, canRequestSign: true });
      const address = await api.getPublicKey();
      if (!address) fail(null, "xBull did not share an account.");
      return signer(id, address, (xdr, network) => api.signXDR(xdr, { publicKey: address, network }));
    }
    if (id === "rabet") {
      const api = w.rabet!;
      const { publicKey } = await api.connect();
      if (!publicKey) fail(null, "Rabet did not share an account.");
      return signer(id, publicKey, async (xdr) => (await api.sign(xdr, "testnet")).xdr);
    }
    const api = w.hanaWallet!.stellar!;
    const address = await api.getPublicKey();
    if (!address) fail(null, "Hana did not share an account.");
    return signer(id, address, (xdr, networkPassphrase) => api.signTransaction({ xdr, accountToSign: address, networkPassphrase }));
  } catch (err) {
    fail(err, `${name} did not share an account.`);
  }
}

/** Restores an earlier Varial connection without a prompt. The other wallets always prompt, so they are not restored. */
export async function restoreWallet(id: string | null): Promise<WalletSigner | null> {
  if (id !== "varial") return null;
  try {
    if (!(await varialInstalled())) return null;
    const allowed = await isAllowed();
    if (!allowed.isAllowed) return null;
    const res = await getAddress();
    if (res.error || !res.address) return null;
    await requireTestnet();
    return varialSigner(res.address);
  } catch {
    return null;
  }
}

export async function disconnectWallet(id: WalletId): Promise<void> {
  try {
    if (id === "varial") await varialDisconnect();
    if (id === "rabet") await injected().rabet?.disconnect?.();
  } catch {
    /* the app forgets the wallet either way */
  }
}
