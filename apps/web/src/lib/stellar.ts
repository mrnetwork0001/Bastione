import { Asset, Keypair, rpc } from "@stellar/stellar-sdk";
import { Client, KeypairSigner } from "@stellar/stellar-sdk/contract";
import { NETWORK } from "../config";
import { decodeContractError, VAULT_ERRORS, type DecodedError, type ErrorTable } from "./util";
import type { WalletSigner } from "./wallet";

/** Who signs a transaction: a local key, or the connected browser wallet. */
export type TxSigner = Keypair | WalletSigner;

export const server = new rpc.Server(NETWORK.rpcUrl, {
  allowHttp: NETWORK.rpcUrl.startsWith("http://"),
});

const clientCache = new Map<string, Promise<Client>>();

/**
 * Spec-driven Soroban contract client (methods come from the on-chain spec).
 * With `signer`, that key is the transaction source and envelope signer.
 */
export function getClient(contractId: string, signer?: TxSigner): Promise<Client> {
  const publicKey = signer?.publicKey();
  const key = `${contractId}:${publicKey ?? "readonly"}`;
  const cached = clientCache.get(key);
  if (cached) return cached;

  const promise = Client.from({
    contractId,
    networkPassphrase: NETWORK.passphrase,
    rpcUrl: NETWORK.rpcUrl,
    publicKey,
    signTransaction: !signer
      ? undefined
      : signer instanceof Keypair
        ? new KeypairSigner(signer, NETWORK.passphrase)
        : signer.signTransaction,
  });
  clientCache.set(key, promise);
  promise.catch(() => clientCache.delete(key));
  return promise;
}

/** Drops cached clients for a contract whose code (and so its spec) changed. */
export function invalidateClient(contractId: string) {
  for (const key of [...clientCache.keys()]) {
    if (key.startsWith(`${contractId}:`)) clientCache.delete(key);
  }
}

type Args = Record<string, unknown> | undefined;

async function build(contractId: string, method: string, args: Args, signer?: TxSigner) {
  const client = (await getClient(contractId, signer)) as unknown as Record<
    string,
    (a?: Args) => Promise<any>
  >;
  const fn = client[method];
  if (typeof fn !== "function") throw new Error(`Contract has no method '${method}'`);
  const tx = await fn(args ?? {});
  // SDK v17 keeps a failed simulation on `tx.simulation.error` instead of throwing.
  const simError = tx.simulation?.error;
  if (typeof simError === "string" && simError.length > 0) throw new Error(simError);
  return tx;
}

/** Simulates a contract call and returns its decoded result. */
export async function readCall<T = unknown>(contractId: string, method: string, args?: Args): Promise<T> {
  return (await build(contractId, method, args)).result as T;
}

export interface RevertProbe extends DecodedError {
  reverted: boolean;
}

/**
 * Simulates a call that is expected to revert and names the contract error.
 * Proves on-chain enforcement without paying for a failing transaction.
 */
export async function expectRevert(
  contractId: string,
  method: string,
  args?: Args,
  table: ErrorTable = VAULT_ERRORS,
  signer?: TxSigner,
): Promise<RevertProbe> {
  try {
    await build(contractId, method, args, signer);
    return { reverted: false, code: null, name: "NoRevert", hint: "The call simulated successfully.", raw: "" };
  } catch (err) {
    return { reverted: true, ...decodeContractError(err, table) };
  }
}

export interface SendResult<T = unknown> {
  hash: string;
  result: T;
}

/** Signs and submits a contract call; returns the tx hash and decoded result. */
export async function sendCall<T = unknown>(
  contractId: string,
  signer: TxSigner,
  method: string,
  args?: Args,
): Promise<SendResult<T>> {
  const tx = await build(contractId, method, args, signer);
  const sent = await tx.signAndSend();
  return { hash: sent.sendTransactionResponse?.hash ?? "", result: sent.result as T };
}

// ---------------------------------------------------------------------------
// Accounts, Friendbot, XLM (native Stellar Asset Contract)
// ---------------------------------------------------------------------------

export function nativeSacId(): string {
  return Asset.native().contractId(NETWORK.passphrase);
}

export async function fundWithFriendbot(address: string): Promise<void> {
  const res = await fetch(`${NETWORK.friendbotUrl}?addr=${encodeURIComponent(address)}`);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Friendbot failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

export interface AccountInfo {
  exists: boolean;
  balances?: Array<{ asset_type: string; balance: string }>;
  error?: string;
}

export async function fetchAccount(address: string): Promise<AccountInfo> {
  try {
    const res = await fetch(`${NETWORK.horizonUrl}/accounts/${address}`);
    if (res.status === 404) return { exists: false };
    if (!res.ok) return { exists: false, error: `Horizon ${res.status}` };
    const data = (await res.json()) as { balances?: Array<{ asset_type: string; balance: string }> };
    return { exists: true, balances: data.balances ?? [] };
  } catch (err) {
    return { exists: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getXlmBalance(address: string): Promise<bigint> {
  try {
    return BigInt(await readCall<bigint>(nativeSacId(), "balance", { id: address }));
  } catch {
    return 0n;
  }
}

export async function transferXlm(signer: TxSigner, to: string, stroops: bigint): Promise<SendResult> {
  return sendCall(nativeSacId(), signer, "transfer", { from: signer.publicKey(), to, amount: stroops });
}
