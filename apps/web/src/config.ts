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

/**
 * The public Stellar Testnet deployment, used when no `.env.local` overrides it,
 * so a fresh clone runs with `pnpm install && pnpm dev`. These are contract IDs
 * and code hashes, not secrets. `pnpm deploy:testnet` writes your own deployment
 * to `.env.local`, including the admin key that the fleet-upgrade step needs.
 */
const PUBLIC_TESTNET = {
  verifierId: "CAKWYP4APCCAROMF24YYCMLLQYDOLFUCWVIDC6XQPU4EXSUFPBBWJ35Q",
  policyId: "CAWMULSL5J5UCSLUA23SUTAYDKUKRC77IZJ4BCUZ2E6XXVB7FVEHQK35",
  factoryId: "CCL6XIB2VZN7X3P2IFWDUEKEWSHO63D5TWKKZOAEKIVTDKXQGY46YRVH",
  registryId: "CCGR4IBQ2G4AKQGWMXX54XB6K2JL2GTEGPSB5BCVXKZFMFEC2F66E7O3",
  vaultWasmV1Hash: "2d068d9e0e4f8e656fd978b97352b0e149defed1b1f5e81eb1448bf3cb5d416f",
  vaultWasmV2Hash: "e9c4e75a11e30afceaa6ecd4a310a5d8b2e3bab320683a13db7a5822c9b3b557",
  adminAddress: "GDNC2PAYNOINL7PN2N4RESWHPCTTLE7XIHG37QT4SNEM6GBKE47F4X4Y",
};

const pick = (value: unknown, fallback: string) => (typeof value === "string" && value ? value : fallback);

export const DEPLOYMENT = {
  verifierId: pick(env.VITE_VERIFIER_ID, PUBLIC_TESTNET.verifierId),
  policyId: pick(env.VITE_POLICY_ID, PUBLIC_TESTNET.policyId),
  factoryId: pick(env.VITE_FACTORY_ID, PUBLIC_TESTNET.factoryId),
  registryId: pick(env.VITE_REGISTRY_ID, PUBLIC_TESTNET.registryId),
  vaultWasmV1Hash: pick(env.VITE_VAULT_WASM_V1_HASH, PUBLIC_TESTNET.vaultWasmV1Hash),
  vaultWasmV2Hash: pick(env.VITE_VAULT_WASM_V2_HASH, PUBLIC_TESTNET.vaultWasmV2Hash),
  adminAddress: pick(env.VITE_ADMIN_ADDRESS, PUBLIC_TESTNET.adminAddress),
  /** Only ever set from `.env.local`; without it the fleet-upgrade step is read-only. */
  demoAdminSecret: pick(env.VITE_DEMO_ADMIN_SECRET, ""),
};

export const IS_CONFIGURED = Boolean(
  DEPLOYMENT.verifierId && DEPLOYMENT.policyId && DEPLOYMENT.factoryId && DEPLOYMENT.registryId,
);

export const DEFAULT_VAULT_FUNDING_XLM = 200;
export const DEFAULT_DAILY_LIMIT_XLM = 100;
export const DEFAULT_PER_TX_LIMIT_XLM = 90;
/** Timelock used by the governed-upgrade demo, short enough to watch. */
export const DEMO_TIMELOCK_SECS = 30;
