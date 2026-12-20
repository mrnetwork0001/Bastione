import { Networks } from "@stellar/stellar-sdk";

const env = import.meta.env;

export const NETWORK = {
  name: env.VITE_NETWORK_NAME ?? "Stellar Testnet",
  passphrase: env.VITE_NETWORK_PASSPHRASE ?? Networks.TESTNET,
  rpcUrl: env.VITE_RPC_URL ?? "https://soroban-testnet.stellar.org",
  horizonUrl: env.VITE_HORIZON_URL ?? "https://horizon-testnet.stellar.org",
  friendbotUrl: env.VITE_FRIENDBOT_URL ?? "https://friendbot.stellar.org",
  explorerUrl: env.VITE_EXPLORER_URL ?? "https://stellar.expert/explorer/testnet",
};

export const DEPLOYMENT = {
  verifierId: (env.VITE_VERIFIER_ID as string | undefined) ?? "",
  policyId: (env.VITE_POLICY_ID as string | undefined) ?? "",
  factoryId: (env.VITE_FACTORY_ID as string | undefined) ?? "",
  registryId: (env.VITE_REGISTRY_ID as string | undefined) ?? "",
  vaultWasmV1Hash: (env.VITE_VAULT_WASM_V1_HASH as string | undefined) ?? "",
  vaultWasmV2Hash: (env.VITE_VAULT_WASM_V2_HASH as string | undefined) ?? "",
  adminAddress: (env.VITE_ADMIN_ADDRESS as string | undefined) ?? "",
  demoAdminSecret: (env.VITE_DEMO_ADMIN_SECRET as string | undefined) ?? "",
};

export const IS_CONFIGURED = Boolean(
  DEPLOYMENT.verifierId && DEPLOYMENT.policyId && DEPLOYMENT.factoryId && DEPLOYMENT.registryId,
);

export const DEFAULT_VAULT_FUNDING_XLM = 200;
export const DEFAULT_DAILY_LIMIT_XLM = 100;
export const DEFAULT_PER_TX_LIMIT_XLM = 90;
/** Timelock used by the governed-upgrade demo, short enough to watch. */
export const DEMO_TIMELOCK_SECS = 30;
