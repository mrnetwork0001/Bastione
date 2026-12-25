import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import {
  DEFAULT_DAILY_LIMIT_XLM,
  DEFAULT_PER_TX_LIMIT_XLM,
  DEFAULT_VAULT_FUNDING_XLM,
  DEMO_TIMELOCK_SECS,
  DEPLOYMENT,
  IS_CONFIGURED,
} from "../config";
import {
  addAgentDigest,
  addRootKeyDigest,
  freezeDigest,
  guardianRecoverDigest,
  passkeyTransferDigest,
  receiptHash,
  revokeAgentDigest,
  rootTransferDigest,
  setGuardiansDigest,
  setPasskeyDigest,
  setRootThresholdDigest,
  unfreezeDigest,
  type CategoryInput,
} from "../lib/digest";
import {
  generateMlDsaKeypair,
  mldsaFingerprint,
  mldsaPublicKeyFromSecret,
  signWithKeyring,
  type MlDsaKeypair,
  type MlDsaSig,
} from "../lib/mldsa";
import { createPasskey, signWithPasskey, type StoredPasskey } from "../lib/passkey";
import {
  expectRevert,
  fetchAccount,
  fundWithFriendbot,
  getXlmBalance,
  nativeSacId,
  readCall,
  sendCall,
  transferXlm,
  type RevertProbe,
  type TxSigner,
} from "../lib/stellar";
import { connectWallet, disconnectWallet, restoreWallet, walletInfo, type WalletId, type WalletSigner } from "../lib/wallet";
import {
  decodeContractError,
  FACTORY_ERRORS,
  fromBase64,
  fromHex,
  REGISTRY_ERRORS,
  toBase64,
  toHex,
  VAULT_ERRORS,
  xlmToStroops,
  type DecodedError,
  type ErrorTable,
} from "../lib/util";

const LS = {
  operatorSecret: "bastione.v2.operatorSecret",
  agentSecret: "bastione.v2.agentSecret",
  admin2Secret: "bastione.v2.admin2Secret",
  keyring: "bastione.v2.keyring",
  vaults: "bastione.v2.vaults",
  merchant: "bastione.v2.merchant",
  selectedVault: "bastione.v2.selectedVault",
  passkeys: "bastione.v2.passkeys",
  factory: "bastione.v2.factory",
  wallet: "bastione.v2.wallet",
};

/** Vaults are remembered per root account: a vault deployed under one root is not another root's. */
const vaultsKey = (root: string) => `${LS.vaults}:${root}`;
const selectedKey = (root: string) => `${LS.selectedVault}:${root}`;

export interface VaultRecord {
  address: string;
  label: string;
  deployedAt: number;
}

export interface VaultStatus {
  version: number;
  quantum_locked: boolean;
  quantum_locked_at: bigint | null | undefined;
  frozen: boolean;
  ed25519_root: string;
  mldsa_pk_hash: Uint8Array;
  root_key_count: number;
  root_threshold: number;
  guardian_count: number;
  guardian_threshold: number;
  has_passkey: boolean;
  verifier: string;
  policy: string;
  factory: string;
  nonce: bigint;
  agent_count: number;
  channel: string;
}

export interface CategoryBudget {
  name: string;
  limit: bigint;
  spent: bigint;
}

export interface PolicyState {
  daily_limit: bigint;
  per_tx_limit: bigint;
  window_start: bigint;
  spent_in_window: bigint;
  allowlist: string[];
  active: boolean;
  valid_until: bigint;
  categories: CategoryBudget[];
}

export interface Attestation {
  vault: string;
  version: number;
  quantum_locked: boolean;
  frozen: boolean;
  mldsa_pk_hash: Uint8Array;
  root_key_count: number;
  root_threshold: number;
  guardian_count: number;
  wasm_hash: Uint8Array;
  attested_at: bigint;
  ledger: number;
}

export interface VaultView {
  record: VaultRecord;
  status: VaultStatus | null;
  balance: bigint;
  policy: PolicyState | null;
  rootHashes: string[];
  guardianHashes: string[];
  attestation: Attestation | null;
  quantumSafe: boolean;
  error?: string;
}

export interface Governance {
  admins: string[];
  threshold: number;
  timelock_secs: bigint;
}

export interface UpgradeProposal {
  id: number;
  new_wasm_hash: Uint8Array;
  proposer: string;
  approvals: string[];
  created_at: bigint;
  eta: bigint;
  canaries: string[];
}

export interface ReceiptView {
  hash: string;
  resource: string;
  amount: bigint;
  category: string;
  txHash: string;
}

export interface TxEntry {
  id: string;
  time: number;
  label: string;
  status: "pending" | "success" | "error" | "reverted";
  hash?: string;
  detail?: string;
  error?: DecodedError;
}

export interface AgentPolicyInput {
  dailyXlm: number;
  perTxXlm: number;
  allowlist: string[];
  /** Session length in minutes; 0 = no expiry. */
  sessionMinutes: number;
  categories: Array<{ name: string; limitXlm: number }>;
}

export type { RevertProbe };

// ---------------------------------------------------------------------------
// localStorage
// ---------------------------------------------------------------------------

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function loadJson<T>(key: string, fallback: T): T {
  const raw = load(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadKeypair(key: string): Keypair {
  const secret = load(key);
  if (secret) {
    try {
      return Keypair.fromSecret(secret);
    } catch {
      /* fall through */
    }
  }
  const kp = Keypair.random();
  save(key, kp.secret());
  return kp;
}

function loadKeyring(): MlDsaKeypair[] {
  const keys: MlDsaKeypair[] = [];
  for (const b64 of loadJson<string[]>(LS.keyring, [])) {
    try {
      const secretKey = fromBase64(b64);
      keys.push({ secretKey, publicKey: mldsaPublicKeyFromSecret(secretKey) });
    } catch {
      /* skip a corrupt entry */
    }
  }
  if (keys.length === 0) {
    keys.push(generateMlDsaKeypair());
    save(LS.keyring, JSON.stringify(keys.map((k) => toBase64(k.secretKey))));
  }
  return keys;
}

function loadPasskeys(): Record<string, StoredPasskey> {
  const raw = loadJson<Record<string, { credentialId: string; publicKey: string }>>(LS.passkeys, {});
  const out: Record<string, StoredPasskey> = {};
  for (const [vault, p] of Object.entries(raw)) {
    out[vault] = { credentialId: p.credentialId, publicKey: fromBase64(p.publicKey) };
  }
  return out;
}

let logCounter = 0;
const nowSecs = () => BigInt(Math.floor(Date.now() / 1000));

export function useWorkbench() {
  // A redeployed factory makes the vaults remembered from the old one unusable.
  useState(() => {
    if (load(LS.factory) !== DEPLOYMENT.factoryId) {
      try {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith(LS.vaults) || key.startsWith(LS.selectedVault)) localStorage.removeItem(key);
        }
      } catch {
        /* storage unavailable */
      }
      save(LS.passkeys, null);
      save(LS.factory, DEPLOYMENT.factoryId);
    }
    return null;
  });

  const [demoOperator] = useState(() => loadKeypair(LS.operatorSecret));
  const [wallet, setWallet] = useState<WalletSigner | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  /** The Ed25519 root: the connected wallet if there is one, else the built-in demo key. */
  const operator: TxSigner = wallet ?? demoOperator;
  const rootAddress = operator.publicKey();
  const [agent] = useState(() => loadKeypair(LS.agentSecret));
  const [admin2] = useState(() => loadKeypair(LS.admin2Secret));
  const [keyring, setKeyring] = useState<MlDsaKeypair[]>(() => loadKeyring());
  const [vaults, setVaults] = useState<VaultRecord[]>(() => loadJson(vaultsKey(demoOperator.publicKey()), []));
  const [selectedVault, setSelectedVault] = useState(() => load(selectedKey(demoOperator.publicKey())) ?? "");
  const [passkeys, setPasskeys] = useState(() => loadPasskeys());
  const [merchant, setMerchantState] = useState(() => {
    const existing = load(LS.merchant);
    if (existing) return existing;
    const generated = Keypair.random().publicKey();
    save(LS.merchant, generated);
    return generated;
  });
  const [vaultViews, setVaultViews] = useState<Record<string, VaultView>>({});
  const [balances, setBalances] = useState({ operator: 0n, agent: 0n, admin2: 0n });
  const [governance, setGovernance] = useState<Governance | null>(null);
  const [proposal, setProposal] = useState<UpgradeProposal | null>(null);
  const [receipts, setReceipts] = useState<ReceiptView[]>([]);
  const [txLog, setTxLog] = useState<TxEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const vaultsRef = useRef(vaults);
  vaultsRef.current = vaults;
  const keyringRef = useRef(keyring);
  keyringRef.current = keyring;

  const admin = useMemo<Keypair | null>(() => {
    if (!DEPLOYMENT.demoAdminSecret) return null;
    try {
      return Keypair.fromSecret(DEPLOYMENT.demoAdminSecret);
    } catch {
      return null;
    }
  }, []);

  const sacId = useMemo(() => nativeSacId(), []);
  const fingerprints = useMemo(() => keyring.map((k) => mldsaFingerprint(k.publicKey)), [keyring]);

  const persistKeyring = useCallback((next: MlDsaKeypair[]) => {
    keyringRef.current = next;
    setKeyring(next);
    save(LS.keyring, JSON.stringify(next.map((k) => toBase64(k.secretKey))));
  }, []);

  /** Adds freshly generated ML-DSA-65 keys to this browser's keyring. */
  const mintKeys = useCallback(
    (count: number): MlDsaKeypair[] => {
      const fresh = Array.from({ length: count }, () => generateMlDsaKeypair());
      persistKeyring([...keyringRef.current, ...fresh]);
      return fresh;
    },
    [persistKeyring],
  );

  const setMerchant = useCallback((value: string) => {
    setMerchantState(value);
    save(LS.merchant, value);
  }, []);

  const selectVault = useCallback(
    (address: string) => {
      setSelectedVault(address);
      save(selectedKey(rootAddress), address);
    },
    [rootAddress],
  );

  // Switching the root account (connecting or disconnecting a wallet) switches to that root's vaults.
  const firstRoot = useRef(true);
  useEffect(() => {
    if (firstRoot.current) {
      firstRoot.current = false;
      return;
    }
    const mine = loadJson<VaultRecord[]>(vaultsKey(rootAddress), []);
    vaultsRef.current = mine;
    setVaults(mine);
    setVaultViews({});
    setSelectedVault(load(selectedKey(rootAddress)) ?? mine[0]?.address ?? "");
  }, [rootAddress]);

  // Restore an earlier wallet connection without prompting.
  useEffect(() => {
    const saved = load(LS.wallet);
    // "connected" is how earlier versions recorded a Varial connection.
    void restoreWallet(saved === "connected" ? "varial" : saved).then((w) => w && setWallet(w));
  }, []);

  // -------------------------------------------------------------------------
  // Transaction log
  // -------------------------------------------------------------------------

  const addLog = useCallback((label: string): string => {
    const id = `tx-${++logCounter}-${Date.now()}`;
    setTxLog((prev) => [{ id, time: Date.now(), label, status: "pending" }, ...prev]);
    return id;
  }, []);

  const updateLog = useCallback((id: string, patch: Partial<TxEntry>) => {
    setTxLog((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  const run = useCallback(
    async <T,>(
      label: string,
      fn: () => Promise<{ hash?: string; result: T; detail?: string }>,
      table: ErrorTable = VAULT_ERRORS,
    ): Promise<T | undefined> => {
      const id = addLog(label);
      setBusy(label);
      try {
        const { hash, result, detail } = await fn();
        updateLog(id, { status: "success", hash, detail });
        return result;
      } catch (err) {
        const decoded = decodeContractError(err, table);
        updateLog(id, { status: "error", error: decoded, detail: `${decoded.name}: ${decoded.hint}` });
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [addLog, updateLog],
  );

  /** Simulates a call that should revert and records the outcome in the log. */
  const probe = useCallback(
    async (
      label: string,
      contractId: string,
      method: string,
      args: Record<string, unknown>,
      table: ErrorTable = VAULT_ERRORS,
      signer?: TxSigner,
    ): Promise<RevertProbe> => {
      const id = addLog(label);
      const result = await expectRevert(contractId, method, args, table, signer);
      updateLog(id, {
        status: result.reverted ? "reverted" : "success",
        detail: result.reverted
          ? `Reverts on-chain: ${result.name} — ${result.hint}`
          : "The call would succeed.",
        error: result.reverted ? result : undefined,
      });
      return result;
    },
    [addLog, updateLog],
  );

  // -------------------------------------------------------------------------
  // Reads
  // -------------------------------------------------------------------------

  /** Connects the chosen wallet as the Ed25519 root. Resolves true when it connected. */
  const connect = useCallback(async (walletId: WalletId): Promise<boolean> => {
    setWalletError(null);
    const id = addLog(`Connect ${walletInfo(walletId).name} as the Ed25519 root`);
    try {
      const w = await connectWallet(walletId);
      setWallet(w);
      save(LS.wallet, walletId);
      updateLog(id, { status: "success", detail: w.publicKey() });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setWalletError(message);
      updateLog(id, { status: "error", detail: message });
      return false;
    }
  }, [addLog, updateLog]);

  const disconnect = useCallback(async () => {
    if (wallet) await disconnectWallet(wallet.walletId);
    setWallet(null);
    setWalletError(null);
    save(LS.wallet, null);
  }, [wallet]);

  const refreshBalances = useCallback(async () => {
    const [op, ag, a2] = await Promise.all([
      getXlmBalance(operator.publicKey()),
      getXlmBalance(agent.publicKey()),
      getXlmBalance(admin2.publicKey()),
    ]);
    setBalances({ operator: op, agent: ag, admin2: a2 });
  }, [operator, agent, admin2]);

  const refreshFleet = useCallback(async () => {
    if (!IS_CONFIGURED) return;
    try {
      const [gov, prop] = await Promise.all([
        readCall<Governance>(DEPLOYMENT.factoryId, "get_governance"),
        readCall<UpgradeProposal | null | undefined>(DEPLOYMENT.factoryId, "get_proposal"),
      ]);
      setGovernance(gov);
      setProposal(prop ?? null);
    } catch {
      /* leave the last known state */
    }
  }, []);

  const refreshVault = useCallback(
    async (address: string) => {
      const record = vaultsRef.current.find((v) => v.address === address);
      if (!record) return;
      try {
        const [status, balance, roots, guardians, policy, attestation, quantumSafe] = await Promise.all([
          readCall<VaultStatus>(address, "get_status"),
          getXlmBalance(address),
          readCall<Uint8Array[]>(address, "get_root_key_hashes"),
          readCall<Uint8Array[]>(address, "get_guardian_hashes"),
          readCall<PolicyState | null | undefined>(address, "get_agent_policy", { agent: agent.publicKey() }).catch(() => null),
          readCall<Attestation | null | undefined>(DEPLOYMENT.registryId, "get_attestation", { vault: address }).catch(() => null),
          readCall<boolean>(DEPLOYMENT.registryId, "is_quantum_safe", { address }).catch(() => false),
        ]);
        setVaultViews((prev) => ({
          ...prev,
          [address]: {
            record,
            status,
            balance,
            policy: policy ?? null,
            rootHashes: roots.map(toHex),
            guardianHashes: guardians.map(toHex),
            attestation: attestation ?? null,
            quantumSafe: Boolean(quantumSafe),
          },
        }));
      } catch (err) {
        const decoded = decodeContractError(err);
        setVaultViews((prev) => ({
          ...prev,
          [address]: {
            record,
            status: null,
            balance: 0n,
            policy: null,
            rootHashes: [],
            guardianHashes: [],
            attestation: null,
            quantumSafe: false,
            error: `${decoded.name}: ${decoded.hint}`,
          },
        }));
      }
    },
    [agent],
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([
      refreshBalances(),
      refreshFleet(),
      ...vaultsRef.current.map((v) => refreshVault(v.address)),
    ]);
  }, [refreshBalances, refreshFleet, refreshVault]);

  useEffect(() => {
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaults.length, rootAddress]);

  // -------------------------------------------------------------------------
  // Signature helpers
  // -------------------------------------------------------------------------

  /**
   * Authorization for a root action. In Hybrid mode the Ed25519 root signs the
   * transaction, so no ML-DSA signatures are sent. Once the vault is
   * quantum-locked (or when `forceMl` is set) the root threshold of ML-DSA-65
   * keys signs the action digest for the current nonce.
   */
  const rootSigs = useCallback(
    async (vault: string, digestFor: (nonce: bigint) => Uint8Array, forceMl = false): Promise<MlDsaSig[]> => {
      const status = await readCall<VaultStatus>(vault, "get_status");
      if (!status.quantum_locked && !forceMl) return [];
      const hashes = (await readCall<Uint8Array[]>(vault, "get_root_key_hashes")).map(toHex);
      return signWithKeyring(keyringRef.current, hashes, status.root_threshold, digestFor(status.nonce));
    },
    [],
  );

  const guardianSigs = useCallback(
    async (vault: string, digestFor: (nonce: bigint) => Uint8Array, need: "one" | "threshold"): Promise<MlDsaSig[]> => {
      const status = await readCall<VaultStatus>(vault, "get_status");
      const hashes = (await readCall<Uint8Array[]>(vault, "get_guardian_hashes")).map(toHex);
      const count = need === "one" ? 1 : status.guardian_threshold;
      return signWithKeyring(keyringRef.current, hashes, count, digestFor(status.nonce));
    },
    [],
  );

  // -------------------------------------------------------------------------
  // Accounts and keys
  // -------------------------------------------------------------------------

  const fund = useCallback(
    async (who: "operator" | "agent" | "admin2") => {
      const kp = who === "operator" ? operator : who === "agent" ? agent : admin2;
      await run(`Fund ${who} via Friendbot`, async () => {
        await fundWithFriendbot(kp.publicKey());
        await refreshBalances();
        return { result: true, detail: kp.publicKey() };
      });
    },
    [admin2, agent, operator, refreshBalances, run],
  );

  const checkReadiness = useCallback((address: string) => fetchAccount(address), []);

  const regenerateMldsa = useCallback(() => {
    persistKeyring([generateMlDsaKeypair(), ...keyringRef.current]);
  }, [persistKeyring]);

  // -------------------------------------------------------------------------
  // Vault lifecycle
  // -------------------------------------------------------------------------

  const deployVault = useCallback(
    async (label: string) => {
      if (!IS_CONFIGURED) return;
      const address = await run<string>(
        `Deploy ${label} via factory (Protocol 28 ExternalRef)`,
        async () => {
          const res = await sendCall<string>(DEPLOYMENT.factoryId, operator, "deploy_vault", {
            salt: crypto.getRandomValues(new Uint8Array(32)),
            ed25519_root: operator.publicKey(),
            mldsa_root_pk: keyringRef.current[0].publicKey,
          });
          return { hash: res.hash, result: String(res.result) };
        },
        FACTORY_ERRORS,
      );
      if (!address) return;
      const next = [...vaultsRef.current, { address, label, deployedAt: Date.now() }];
      vaultsRef.current = next;
      setVaults(next);
      save(vaultsKey(operator.publicKey()), JSON.stringify(next));
      selectVault(address);

      await run(`Fund ${label} with ${DEFAULT_VAULT_FUNDING_XLM} XLM`, async () => {
        const res = await transferXlm(operator, address, xlmToStroops(DEFAULT_VAULT_FUNDING_XLM));
        return { hash: res.hash, result: true };
      });
      await Promise.all([refreshVault(address), refreshBalances()]);
    },
    [operator, refreshBalances, refreshVault, run, selectVault],
  );

  // -------------------------------------------------------------------------
  // Delegated agent: policy, spend, paid calls
  // -------------------------------------------------------------------------

  const addAgent = useCallback(
    async (vault: string, input: AgentPolicyInput) => {
      const daily = xlmToStroops(input.dailyXlm);
      const perTx = xlmToStroops(input.perTxXlm);
      const validUntil = input.sessionMinutes > 0 ? nowSecs() + BigInt(Math.round(input.sessionMinutes * 60)) : 0n;
      const cats: CategoryInput[] = input.categories.map((c) => ({ name: c.name, limit: xlmToStroops(c.limitXlm) }));
      await run("Set agent policy: caps, allowlist, session expiry, category budgets", async () => {
        const sigs = await rootSigs(vault, (n) =>
          addAgentDigest(vault, agent.publicKey(), daily, perTx, input.allowlist, validUntil, cats, n),
        );
        const res = await sendCall(vault, operator, "add_agent", {
          agent: agent.publicKey(),
          daily_limit: daily,
          per_tx_limit: perTx,
          allowlist: input.allowlist,
          valid_until: validUntil,
          categories: cats.map((c) => ({ ...c, spent: 0n })),
          sigs,
        });
        return { hash: res.hash, result: res.result };
      });
      await refreshVault(vault);
    },
    [agent, operator, refreshVault, rootSigs, run],
  );

  const revokeAgent = useCallback(
    async (vault: string) => {
      await run("Revoke agent (kill switch)", async () => {
        const sigs = await rootSigs(vault, (n) => revokeAgentDigest(vault, agent.publicKey(), n));
        const res = await sendCall(vault, operator, "revoke_agent", { agent: agent.publicKey(), sigs });
        return { hash: res.hash, result: res.result };
      });
      await refreshVault(vault);
    },
    [agent, operator, refreshVault, rootSigs, run],
  );

  const agentTransfer = useCallback(
    async (vault: string, to: string, amountXlm: number) => {
      await run(`Agent sends ${amountXlm} XLM`, async () => {
        const res = await sendCall<bigint>(vault, agent, "execute_agent_transfer", {
          agent: agent.publicKey(),
          token: sacId,
          to,
          amount: xlmToStroops(amountXlm),
        });
        return { hash: res.hash, result: res.result };
      });
      await Promise.all([refreshVault(vault), refreshBalances()]);
    },
    [agent, refreshBalances, refreshVault, run, sacId],
  );

  const simulateAgentTransfer = useCallback(
    (vault: string, to: string, amountXlm: number) =>
      probe(
        `Simulate agent spend of ${amountXlm} XLM`,
        vault,
        "execute_agent_transfer",
        { agent: agent.publicKey(), token: sacId, to, amount: xlmToStroops(amountXlm) },
        VAULT_ERRORS,
        agent,
      ),
    [agent, probe, sacId],
  );

  /**
   * Pays for a resource the way an x402 client does: it answers a payment
   * request and records the request's hash on-chain in the same transaction.
   */
  const agentPayment = useCallback(
    async (vault: string, resource: string, amountXlm: number, category: string) => {
      const amount = xlmToStroops(amountXlm);
      const request = {
        resource,
        payTo: merchant,
        asset: sacId,
        amount: amount.toString(),
        nonce: toHex(crypto.getRandomValues(new Uint8Array(8))),
      };
      const hash = receiptHash(request);
      const sent = await run<string>(`Agent pays ${amountXlm} XLM for ${resource} [${category}]`, async () => {
        const res = await sendCall(vault, agent, "execute_agent_payment", {
          agent: agent.publicKey(),
          token: sacId,
          to: merchant,
          amount,
          category,
          receipt_hash: hash,
        });
        return { hash: res.hash, result: res.hash, detail: `receipt ${toHex(hash).slice(0, 20)}… recorded on-chain` };
      });
      if (sent !== undefined) {
        setReceipts((prev) => [{ hash: toHex(hash), resource, amount, category, txHash: sent }, ...prev]);
      }
      await Promise.all([refreshVault(vault), refreshBalances()]);
    },
    [agent, merchant, refreshBalances, refreshVault, run, sacId],
  );

  const simulateAgentPayment = useCallback(
    (vault: string, amountXlm: number, category: string, reuseReceipt?: string) =>
      probe(
        reuseReceipt
          ? "Simulate paying the same receipt twice"
          : `Simulate a ${amountXlm} XLM payment in category "${category}"`,
        vault,
        "execute_agent_payment",
        {
          agent: agent.publicKey(),
          token: sacId,
          to: merchant,
          amount: xlmToStroops(amountXlm),
          category,
          receipt_hash: reuseReceipt ? fromHex(reuseReceipt) : crypto.getRandomValues(new Uint8Array(32)),
        },
        VAULT_ERRORS,
        agent,
      ),
    [agent, merchant, probe, sacId],
  );

  // -------------------------------------------------------------------------
  // Passkey (Hybrid mode)
  // -------------------------------------------------------------------------

  const registerPasskey = useCallback(
    async (vault: string) => {
      await run("Register a passkey (secp256r1) as a vault signer", async () => {
        const passkey = await createPasskey();
        const sigs = await rootSigs(vault, (n) => setPasskeyDigest(vault, passkey.publicKey, n));
        const res = await sendCall(vault, operator, "set_passkey", { pubkey: passkey.publicKey, sigs });
        setPasskeys((prev) => {
          const next = { ...prev, [vault]: passkey };
          save(
            LS.passkeys,
            JSON.stringify(
              Object.fromEntries(
                Object.entries(next).map(([v, p]) => [v, { credentialId: p.credentialId, publicKey: toBase64(p.publicKey) }]),
              ),
            ),
          );
          return next;
        });
        return { hash: res.hash, result: true };
      });
      await refreshVault(vault);
    },
    [operator, refreshVault, rootSigs, run],
  );

  const passkeyTransfer = useCallback(
    async (vault: string, to: string, amountXlm: number) => {
      const passkey = passkeys[vault];
      if (!passkey) return;
      await run(`Passkey approves a ${amountXlm} XLM transfer`, async () => {
        const status = await readCall<VaultStatus>(vault, "get_status");
        const amount = xlmToStroops(amountXlm);
        const digest = passkeyTransferDigest(vault, sacId, to, amount, status.nonce);
        const assertion = await signWithPasskey(passkey, digest);
        const res = await sendCall(vault, operator, "execute_passkey_transfer", { token: sacId, to, amount, assertion });
        return { hash: res.hash, result: true, detail: "WebAuthn assertion verified on-chain with secp256r1_verify" };
      });
      await refreshVault(vault);
    },
    [operator, passkeys, refreshVault, run, sacId],
  );

  // -------------------------------------------------------------------------
  // Threshold root and guardians
  // -------------------------------------------------------------------------

  const addRootKey = useCallback(
    async (vault: string) => {
      await run("Add an ML-DSA-65 root key", async () => {
        const [key] = mintKeys(1);
        const sigs = await rootSigs(vault, (n) => addRootKeyDigest(vault, key.publicKey, n));
        const res = await sendCall<number>(vault, operator, "add_root_key", { mldsa_pk: key.publicKey, sigs });
        return { hash: res.hash, result: res.result, detail: `key index ${res.result}` };
      });
      await refreshVault(vault);
    },
    [mintKeys, operator, refreshVault, rootSigs, run],
  );

  const setRootThreshold = useCallback(
    async (vault: string, threshold: number) => {
      await run(`Set the root threshold to ${threshold}`, async () => {
        const sigs = await rootSigs(vault, (n) => setRootThresholdDigest(vault, threshold, n));
        const res = await sendCall(vault, operator, "set_root_threshold", { threshold, sigs });
        return { hash: res.hash, result: true };
      });
      await refreshVault(vault);
    },
    [operator, refreshVault, rootSigs, run],
  );

  const appointGuardians = useCallback(
    async (vault: string, count: number, threshold: number) => {
      await run(`Appoint ${count} ML-DSA-65 guardians (threshold ${threshold})`, async () => {
        const keys = mintKeys(count).map((k) => k.publicKey);
        const sigs = await rootSigs(vault, (n) => setGuardiansDigest(vault, keys, threshold, n));
        const res = await sendCall(vault, operator, "set_guardians", { guardian_pks: keys, threshold, sigs });
        return { hash: res.hash, result: true };
      });
      await refreshVault(vault);
    },
    [mintKeys, operator, refreshVault, rootSigs, run],
  );

  const freeze = useCallback(
    async (vault: string) => {
      await run("Guardian freeze (one guardian signature)", async () => {
        const sigs = await guardianSigs(vault, (n) => freezeDigest(vault, n), "one");
        const res = await sendCall(vault, operator, "freeze", { sigs });
        return { hash: res.hash, result: true };
      });
      await refreshVault(vault);
    },
    [guardianSigs, operator, refreshVault, run],
  );

  const unfreeze = useCallback(
    async (vault: string) => {
      await run("Guardian unfreeze (guardian threshold)", async () => {
        const sigs = await guardianSigs(vault, (n) => unfreezeDigest(vault, n), "threshold");
        const res = await sendCall(vault, operator, "unfreeze", { sigs });
        return { hash: res.hash, result: true };
      });
      await refreshVault(vault);
    },
    [guardianSigs, operator, refreshVault, run],
  );

  const guardianRecover = useCallback(
    async (vault: string) => {
      await run("Guardian recovery: install a new ML-DSA-65 root key", async () => {
        const [key] = mintKeys(1);
        const sigs = await guardianSigs(vault, (n) => guardianRecoverDigest(vault, key.publicKey, n), "threshold");
        const res = await sendCall(vault, operator, "guardian_recover", { new_root_pk: key.publicKey, sigs });
        return { hash: res.hash, result: true, detail: `new root ${mldsaFingerprint(key.publicKey).slice(0, 20)}…` };
      });
      await refreshVault(vault);
    },
    [guardianSigs, mintKeys, operator, refreshVault, run],
  );

  // -------------------------------------------------------------------------
  // Quantum Lock and root transfers
  // -------------------------------------------------------------------------

  const quantumLock = useCallback(
    async (vault: string) => {
      await run("Quantum Lock: revoke the classical signers on-chain", async () => {
        const res = await sendCall(vault, operator, "quantum_lock");
        return { hash: res.hash, result: true };
      });
      await refreshVault(vault);
    },
    [operator, refreshVault, run],
  );

  const simulateEd25519RootTransfer = useCallback(
    (vault: string, to: string, amountXlm: number) =>
      probe(
        `Simulate a classical Ed25519 root transfer of ${amountXlm} XLM`,
        vault,
        "execute_root_transfer",
        { token: sacId, to, amount: xlmToStroops(amountXlm), sigs: [] },
        VAULT_ERRORS,
        operator,
      ),
    [operator, probe, sacId],
  );

  /** Simulates a root transfer signed by one key fewer than the threshold. */
  const simulateUnderThreshold = useCallback(
    async (vault: string, to: string, amountXlm: number) => {
      const status = await readCall<VaultStatus>(vault, "get_status");
      const hashes = (await readCall<Uint8Array[]>(vault, "get_root_key_hashes")).map(toHex);
      const amount = xlmToStroops(amountXlm);
      const digest = rootTransferDigest(vault, sacId, to, amount, status.nonce);
      const sigs = signWithKeyring(keyringRef.current, hashes, Math.max(1, status.root_threshold - 1), digest);
      return probe(
        `Simulate a root transfer with ${sigs.length} of ${status.root_threshold} signatures`,
        vault,
        "execute_root_transfer",
        { token: sacId, to, amount, sigs },
        VAULT_ERRORS,
        operator,
      );
    },
    [operator, probe, sacId],
  );

  const rootTransferMlDsa = useCallback(
    async (vault: string, to: string, amountXlm: number) => {
      await run(`ML-DSA-65 signed root transfer of ${amountXlm} XLM`, async () => {
        const amount = xlmToStroops(amountXlm);
        const sigs = await rootSigs(vault, (n) => rootTransferDigest(vault, sacId, to, amount, n), true);
        const res = await sendCall(vault, operator, "execute_root_transfer", { token: sacId, to, amount, sigs });
        return {
          hash: res.hash,
          result: true,
          detail: `signed by root key${sigs.length > 1 ? "s" : ""} ${sigs.map((s) => s.key_index).join(" + ")}`,
        };
      });
      await refreshVault(vault);
    },
    [operator, refreshVault, rootSigs, run, sacId],
  );

  // -------------------------------------------------------------------------
  // Registry
  // -------------------------------------------------------------------------

  const attest = useCallback(
    async (vault: string) => {
      await run(
        "Publish a quantum-readiness attestation",
        async () => {
          const res = await sendCall<Attestation>(DEPLOYMENT.registryId, operator, "attest", { vault });
          return {
            hash: res.hash,
            result: true,
            detail: res.result.quantum_locked ? "attested: quantum-locked" : "attested: hybrid (not yet quantum-safe)",
          };
        },
        REGISTRY_ERRORS,
      );
      await refreshVault(vault);
    },
    [operator, refreshVault, run],
  );

  // -------------------------------------------------------------------------
  // Fleet upgrades
  // -------------------------------------------------------------------------

  const refreshVaults = useCallback(
    () => Promise.all([refreshFleet(), ...vaultsRef.current.map((v) => refreshVault(v.address))]),
    [refreshFleet, refreshVault],
  );

  const v2Hash = useMemo(() => fromHex(DEPLOYMENT.vaultWasmV2Hash), []);

  const fleetSend = useCallback(
    async (label: string, signer: TxSigner | null, method: string, args: Record<string, unknown>) => {
      if (!signer) return;
      await run(
        label,
        async () => {
          const res = await sendCall(DEPLOYMENT.factoryId, signer, method, args);
          return { hash: res.hash, result: true };
        },
        FACTORY_ERRORS,
      );
      await refreshVaults();
    },
    [refreshVaults, run],
  );

  const upgradeFleet = useCallback(
    () => fleetSend("Upgrade the fleet v1 → v2 in one transaction", admin, "upgrade_fleet", { new_vault_wasm_hash: v2Hash }),
    [admin, fleetSend, v2Hash],
  );

  const configureGovernance = useCallback(
    () =>
      fleetSend(`Put the factory under 2-admin governance with a ${DEMO_TIMELOCK_SECS}s timelock`, admin, "configure_governance", {
        caller: admin?.publicKey(),
        admins: [admin?.publicKey(), admin2.publicKey()],
        threshold: 2,
        timelock_secs: BigInt(DEMO_TIMELOCK_SECS),
      }),
    [admin, admin2, fleetSend],
  );

  const proposeUpgrade = useCallback(
    () => fleetSend("Admin 1 proposes the v2 upgrade", admin, "propose_upgrade", { caller: admin?.publicKey(), new_vault_wasm_hash: v2Hash }),
    [admin, fleetSend, v2Hash],
  );

  const approveUpgrade = useCallback(
    () => fleetSend("Admin 2 approves the proposal", admin2, "approve_upgrade", { caller: admin2.publicKey() }),
    [admin2, fleetSend],
  );

  const canaryUpgrade = useCallback(
    (vault: string) => fleetSend("Roll the proposal to one canary vault", admin, "canary_upgrade", { caller: admin?.publicKey(), vault }),
    [admin, fleetSend],
  );

  const executeUpgrade = useCallback(
    () => fleetSend("Execute the upgrade for the whole fleet", admin, "execute_upgrade", { caller: admin?.publicKey() }),
    [admin, fleetSend],
  );

  const cancelUpgrade = useCallback(
    () => fleetSend("Cancel the proposal and recall the canaries", admin, "cancel_upgrade", { caller: admin?.publicKey() }),
    [admin, fleetSend],
  );

  const simulateFleet = useCallback(
    (label: string, method: string, args: Record<string, unknown>) =>
      probe(label, DEPLOYMENT.factoryId, method, args, FACTORY_ERRORS, admin ?? undefined),
    [admin, probe],
  );

  const resetDemo = useCallback(() => {
    Object.values(LS).forEach((k) => save(k, null));
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("bastione.v2.done:"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    window.location.reload();
  }, []);

  const currentView: VaultView | null = selectedVault ? (vaultViews[selectedVault] ?? null) : null;

  /** How many of the selected vault's root / guardian keys this browser holds. */
  const heldRootKeys = currentView ? currentView.rootHashes.filter((h) => fingerprints.includes(h)).length : 0;
  const heldGuardianKeys = currentView ? currentView.guardianHashes.filter((h) => fingerprints.includes(h)).length : 0;

  return {
    configured: IS_CONFIGURED,
    sacId,
    operator,
    walletConnected: Boolean(wallet),
    walletName: wallet?.walletName ?? "",
    clearWalletError: () => setWalletError(null),
    walletError,
    connect,
    disconnect,
    agent,
    admin,
    admin2,
    keyring,
    fingerprints,
    merchant,
    setMerchant,
    vaults,
    vaultViews,
    currentView,
    selectedVault,
    selectVault,
    balances,
    governance,
    proposal,
    receipts,
    passkey: selectedVault ? (passkeys[selectedVault] ?? null) : null,
    heldRootKeys,
    heldGuardianKeys,
    txLog,
    busy,
    fund,
    checkReadiness,
    regenerateMldsa,
    deployVault,
    addAgent,
    revokeAgent,
    agentTransfer,
    simulateAgentTransfer,
    agentPayment,
    simulateAgentPayment,
    registerPasskey,
    passkeyTransfer,
    addRootKey,
    setRootThreshold,
    appointGuardians,
    freeze,
    unfreeze,
    guardianRecover,
    quantumLock,
    simulateEd25519RootTransfer,
    simulateUnderThreshold,
    rootTransferMlDsa,
    attest,
    upgradeFleet,
    configureGovernance,
    proposeUpgrade,
    approveUpgrade,
    canaryUpgrade,
    executeUpgrade,
    cancelUpgrade,
    simulateFleet,
    refreshAll,
    resetDemo,
    defaults: { daily: DEFAULT_DAILY_LIMIT_XLM, perTx: DEFAULT_PER_TX_LIMIT_XLM },
  };
}

export type Workbench = ReturnType<typeof useWorkbench>;
