import { StrKey } from "@stellar/stellar-sdk";
import { DEPLOYMENT } from "../config";
import { fetchAccount, readCall } from "./stellar";

export type Exposure = "exposed" | "hybrid" | "locked" | "unknown" | "invalid";

export interface ScanResult {
  address: string;
  kind: "account" | "vault" | "contract" | "invalid";
  exposure: Exposure;
  detail: string;
  xlm?: number;
}

interface VaultStatusLite {
  quantum_locked: boolean;
  frozen: boolean;
  root_key_count: number;
  root_threshold: number;
  guardian_count: number;
  version: number;
}

/**
 * Classifies one address.
 * - `G…` account: controlled by an Ed25519 key, so quantum exposed.
 * - `C…` contract: checked against the Bastione registry. A vault of the
 *   trusted factory is read live and reported as hybrid or quantum-locked.
 *   Any other contract is reported as unknown; this tool cannot judge it.
 */
export async function scanAddress(raw: string): Promise<ScanResult> {
  const address = raw.trim();
  if (StrKey.isValidEd25519PublicKey(address)) {
    const info = await fetchAccount(address);
    const xlm = Number(info.balances?.find((b) => b.asset_type === "native")?.balance ?? 0);
    return {
      address,
      kind: "account",
      exposure: "exposed",
      xlm: info.exists ? xlm : undefined,
      detail: info.exists
        ? `Ed25519 account holding ${xlm.toLocaleString()} XLM`
        : info.error
          ? `Ed25519 account (Horizon unreachable: ${info.error})`
          : "Ed25519 account, not funded on this network",
    };
  }
  if (StrKey.isValidContract(address)) {
    try {
      const isVault = await readCall<boolean>(DEPLOYMENT.registryId, "is_bastione_vault", { address });
      if (!isVault) {
        return { address, kind: "contract", exposure: "unknown", detail: "Contract not deployed by the Bastione factory" };
      }
      const st = await readCall<VaultStatusLite>(address, "get_status");
      const shape = `${st.root_threshold}-of-${st.root_key_count} ML-DSA-65 root, ${st.guardian_count} guardian(s), v${st.version}`;
      return {
        address,
        kind: "vault",
        exposure: st.quantum_locked ? "locked" : "hybrid",
        detail: st.quantum_locked
          ? `Quantum-locked vault${st.frozen ? " (frozen)" : ""}: ${shape}`
          : `Hybrid vault, Ed25519 root still active: ${shape}`,
      };
    } catch (err) {
      return { address, kind: "contract", exposure: "unknown", detail: err instanceof Error ? err.message.split("\n")[0] : "Could not read contract" };
    }
  }
  return { address, kind: "invalid", exposure: "invalid", detail: "Not a Stellar account or contract address" };
}

export async function scanAddresses(addresses: string[], onResult: (r: ScanResult) => void): Promise<void> {
  const unique = [...new Set(addresses.map((a) => a.trim()).filter(Boolean))];
  // Small batches keep Horizon and the RPC inside their rate limits.
  for (let i = 0; i < unique.length; i += 4) {
    const batch = await Promise.all(unique.slice(i, i + 4).map(scanAddress));
    batch.forEach(onResult);
  }
}

export function factoryVaults(): Promise<string[]> {
  return readCall<string[]>(DEPLOYMENT.factoryId, "list_vaults");
}
