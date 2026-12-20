#!/usr/bin/env node
/**
 * Bastione end-to-end Testnet run (headless version of the full feature set).
 *
 *   pnpm demo:e2e
 *
 * Requires deployments.testnet.json (created by scripts/deploy-testnet.sh) and
 * the testnet admin secret in apps/web/.env.local (or ADMIN_SECRET).
 *
 * Every step is a live Testnet transaction, or a simulation where the point
 * is that the network refuses the call. The script throws on the first check
 * that does not hold.
 *
 * Note: step 13 puts the factory under 2-admin governance, which one admin
 * cannot undo. Redeploy (pnpm deploy:testnet) for a fresh single-admin factory.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { Client, KeypairSigner } from "@stellar/stellar-sdk/contract";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  addRootKeyDigest,
  base64url,
  freezeDigest,
  guardianRecoverDigest,
  hexOf,
  passkeyTransferDigest,
  receiptHash,
  rootTransferDigest,
  unfreezeDigest,
} from "../apps/web/src/lib/digest.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const HORIZON_URL = process.env.HORIZON_URL ?? "https://horizon-testnet.stellar.org";
const FRIENDBOT_URL = process.env.FRIENDBOT_URL ?? "https://friendbot.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const TIMELOCK_SECS = 20;

const VAULT_ERR: Record<number, string> = {
  3: "QuantumLocked", 5: "InvalidMldsaSignature", 13: "ExceedsDailyLimit", 18: "SessionExpired",
  19: "CategoryNotAllowed", 20: "ExceedsCategoryBudget", 30: "ThresholdNotMet", 36: "Frozen",
  41: "InvalidWebAuthn", 42: "ReceiptAlreadyRecorded",
};
const FACTORY_ERR: Record<number, string> = { 5: "GovernanceRequired", 10: "NotEnoughApprovals", 11: "TimelockNotElapsed" };

function loadDeployment() {
  const p = path.join(root, "deployments.testnet.json");
  if (!fs.existsSync(p)) throw new Error("deployments.testnet.json not found — run ./scripts/deploy-testnet.sh first");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function loadAdminSecret(): string {
  if (process.env.ADMIN_SECRET) return process.env.ADMIN_SECRET;
  const envPath = path.join(root, "apps/web/.env.local");
  if (fs.existsSync(envPath)) {
    const match = fs.readFileSync(envPath, "utf8").match(/^VITE_DEMO_ADMIN_SECRET=(.+)$/m);
    if (match) return match[1].trim();
  }
  throw new Error("Admin secret not found. Set ADMIN_SECRET or run scripts/deploy-testnet.sh");
}

const stroops = (xlm: number) => BigInt(Math.round(xlm * 1e7));
const xlm = (s: unknown) => Number(s) / 1e7;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function clientFor(contractId: string, signer?: Keypair): Promise<any> {
  return Client.from({
    contractId,
    networkPassphrase: PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey: signer?.publicKey(),
    signTransaction: signer ? new KeypairSigner(signer, PASSPHRASE) : undefined,
  });
}

async function build(client: any, method: string, args: Record<string, unknown> = {}) {
  const fn = client[method];
  if (typeof fn !== "function") throw new Error(`no method ${method}`);
  return fn(args);
}

async function read(client: any, method: string, args: Record<string, unknown> = {}) {
  const tx = await build(client, method, args);
  if (tx.simulation?.error) throw new Error(`${method} failed: ${tx.simulation.error}`);
  return tx.result;
}

async function send(client: any, method: string, args: Record<string, unknown> = {}) {
  const tx = await build(client, method, args);
  if (tx.simulation?.error) throw new Error(`${method} would revert: ${String(tx.simulation.error).split("\n")[0]}`);
  const sent = await tx.signAndSend();
  const hash = sent.sendTransactionResponse?.hash ?? "";
  console.log(`   🔗 ${method}: https://stellar.expert/explorer/testnet/tx/${hash}`);
  return { hash, result: sent.result };
}

/** Simulates a call that must revert and returns the contract error name. */
async function mustRevert(client: any, method: string, args: Record<string, unknown>, names: Record<number, string>, expected: string) {
  let message: string | null = null;
  try {
    const tx = await build(client, method, args);
    message = tx.simulation?.error ? String(tx.simulation.error) : null;
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  if (!message) throw new Error(`${method} was expected to revert with ${expected} but simulated successfully`);
  const code = message.match(/Error\(Contract, #(\d+)\)/)?.[1];
  const name = code ? (names[Number(code)] ?? `#${code}`) : message.split("\n")[0];
  if (name !== expected) throw new Error(`${method}: expected ${expected}, got ${name}`);
  ok(`${method} reverts on-chain with ${expected}`);
}

function expect(cond: unknown, msg: string) {
  if (!cond) throw new Error(`check failed: ${msg}`);
}

async function fund(address: string) {
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(address)}`);
  if (!res.ok && res.status !== 400) throw new Error(`Friendbot failed for ${address}: ${res.status}`);
  for (let i = 0; i < 12; i++) {
    if ((await fetch(`${HORIZON_URL}/accounts/${address}`)).ok) return;
    await sleep(1500);
  }
  throw new Error(`account ${address} did not appear`);
}

let stepNo = 0;
const step = (msg: string) => console.log(`\n${String(++stepNo).padStart(2, " ")}. ${msg}`);
const ok = (msg: string) => console.log(`   ✅ ${msg}`);

// --- ML-DSA-65 helpers ------------------------------------------------------
interface MlKey { publicKey: Uint8Array; secretKey: Uint8Array }
const mlKey = (): MlKey => ml_dsa65.keygen(crypto.getRandomValues(new Uint8Array(32)));
const mlSigs = (digest: Uint8Array, signers: Array<[number, MlKey]>) =>
  signers.map(([key_index, k]) => ({ key_index, signature: ml_dsa65.sign(digest, k.secretKey) }));

// --- Passkey (WebAuthn) simulated with a local P-256 key --------------------
const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
function passkeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]);
  return { privateKey, publicKey: new Uint8Array(raw) };
}
/** Builds the assertion a browser authenticator returns for `challenge`. */
function webauthnAssertion(privateKey: crypto.KeyObject, challenge: Uint8Array) {
  const clientDataJSON = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge: base64url(challenge), origin: "http://localhost:5173", crossOrigin: false }),
  );
  const authData = Buffer.concat([Buffer.from(sha256(Buffer.from("localhost"))), Buffer.from([0x05]), Buffer.from([0, 0, 0, 1])]);
  const signed = Buffer.concat([authData, Buffer.from(sha256(clientDataJSON))]);
  const sig = crypto.sign("sha256", signed, { key: privateKey, dsaEncoding: "ieee-p1363" });
  // Soroban requires the low-S form of the signature.
  let s = BigInt("0x" + sig.subarray(32).toString("hex"));
  if (s > P256_N / 2n) s = P256_N - s;
  const signature = Buffer.concat([sig.subarray(0, 32), Buffer.from(s.toString(16).padStart(64, "0"), "hex")]);
  return { authenticator_data: authData, client_data_json: clientDataJSON, signature };
}

async function main() {
  const d = loadDeployment();
  const admin = Keypair.fromSecret(loadAdminSecret());
  const sac = Asset.native().contractId(PASSPHRASE);

  const rootKp = Keypair.random();
  const agentKp = Keypair.random();
  const admin2 = Keypair.random();
  const merchant = Keypair.random().publicKey();
  const k0 = mlKey(), k1 = mlKey(), k2 = mlKey();
  const g0 = mlKey(), g1 = mlKey(), g2 = mlKey();

  console.log("Bastione E2E — all features, Stellar Testnet");
  console.log("  factory :", d.factoryId);
  console.log("  registry:", d.registryId);
  console.log("  root    :", rootKp.publicKey());
  console.log("  agent   :", agentKp.publicKey());

  step("Fund root, agent and a second fleet admin via Friendbot");
  await Promise.all([fund(rootKp.publicKey()), fund(agentKp.publicKey()), fund(admin2.publicKey())]);
  ok("accounts funded");

  const factoryRoot = await clientFor(d.factoryId, rootKp);
  const factoryAdmin = await clientFor(d.factoryId, admin);
  const factoryAdmin2 = await clientFor(d.factoryId, admin2);
  const registry = await clientFor(d.registryId, rootKp);
  const sacRoot = await clientFor(sac, rootKp);

  step("Deploy Vault A and Vault B from the Protocol 28 factory");
  const deploy = async () =>
    String((await send(factoryRoot, "deploy_vault", {
      salt: crypto.getRandomValues(new Uint8Array(32)),
      ed25519_root: rootKp.publicKey(),
      mldsa_root_pk: k0.publicKey,
    })).result);
  const vaultA = await deploy();
  const vaultB = await deploy();
  const A = await clientFor(vaultA, rootKp);
  const B = await clientFor(vaultB, rootKp);
  const Aagent = await clientFor(vaultA, agentKp);
  expect(Number(await read(A, "version")) === 1 && Number(await read(B, "version")) === 1, "both vaults at v1");
  ok(`Vault A ${vaultA}`);
  ok(`Vault B ${vaultB} — both report version() == 1`);
  const nonce = async () => BigInt((await read(A, "get_status")).nonce);

  step("Fund Vault A with 200 XLM");
  await send(sacRoot, "transfer", { from: rootKp.publicKey(), to: vaultA, amount: stroops(200) });

  step("Time-boxed agent session with category budgets (feature: session keys)");
  const validUntil = BigInt(Math.floor(Date.now() / 1000) + 3600);
  await send(A, "add_agent", {
    agent: agentKp.publicKey(),
    daily_limit: stroops(100),
    per_tx_limit: stroops(90),
    allowlist: [merchant],
    valid_until: validUntil,
    categories: [
      { name: "general", limit: stroops(200), spent: 0n },
      { name: "api", limit: stroops(10), spent: 0n },
    ],
    sigs: [],
  });
  const policy = await read(A, "get_agent_policy", { agent: agentKp.publicKey() });
  expect(BigInt(policy.valid_until) === validUntil && policy.categories.length === 2, "policy stored with expiry + categories");
  ok(`session expires at ${new Date(Number(validUntil) * 1000).toISOString()}; budgets: general 200, api 10 (daily cap 100)`);

  step("Agent spend: passes inside the policy, reverts outside it");
  const spend = await send(Aagent, "execute_agent_transfer", { agent: agentKp.publicKey(), token: sac, to: merchant, amount: stroops(25) });
  expect(xlm(spend.result) === 75, "75 XLM daily allowance left");
  ok("25 XLM sent, 75 XLM of the daily cap left");
  await mustRevert(Aagent, "execute_agent_transfer", { agent: agentKp.publicKey(), token: sac, to: merchant, amount: stroops(90) }, VAULT_ERR, "ExceedsDailyLimit");

  step("x402-style paid call: pay and record the receipt in one transaction (feature: on-chain receipts)");
  const request = { resource: "https://api.example/v1/report", payTo: merchant, asset: sac, amount: stroops(4).toString(), nonce: hexOf(crypto.getRandomValues(new Uint8Array(8))) };
  const receipt = receiptHash(request);
  const payArgs = { agent: agentKp.publicKey(), token: sac, to: merchant, amount: stroops(4), category: "api", receipt_hash: receipt };
  await send(Aagent, "execute_agent_payment", payArgs);
  const stored = await read(A, "get_receipt", { receipt_hash: receipt });
  expect(stored && BigInt(stored.amount) === stroops(4) && stored.category === "api", "receipt stored on-chain");
  ok(`receipt ${hexOf(receipt).slice(0, 16)}… recorded: 4 XLM, category "api"`);
  await mustRevert(Aagent, "execute_agent_payment", payArgs, VAULT_ERR, "ReceiptAlreadyRecorded");
  await mustRevert(Aagent, "execute_agent_payment", { ...payArgs, receipt_hash: sha256(receipt), amount: stroops(8) }, VAULT_ERR, "ExceedsCategoryBudget");
  await mustRevert(Aagent, "execute_agent_payment", { ...payArgs, receipt_hash: sha256(receipt), category: "payroll" }, VAULT_ERR, "CategoryNotAllowed");

  step("Passkey approval in Hybrid mode (feature: secp256r1 / WebAuthn signer)");
  const pass = passkeyPair();
  await send(A, "set_passkey", { pubkey: pass.publicKey, sigs: [] });
  const passDigest = passkeyTransferDigest(vaultA, sac, merchant, stroops(3), await nonce());
  await send(A, "execute_passkey_transfer", { token: sac, to: merchant, amount: stroops(3), assertion: webauthnAssertion(pass.privateKey, passDigest) });
  ok("3 XLM moved on a WebAuthn assertion verified by secp256r1_verify");
  await mustRevert(A, "execute_passkey_transfer", { token: sac, to: merchant, amount: stroops(50), assertion: webauthnAssertion(pass.privateKey, passDigest) }, VAULT_ERR, "InvalidWebAuthn");

  step("Raise the root to 2-of-3 ML-DSA-65 keys (feature: threshold root)");
  await send(A, "add_root_key", { mldsa_pk: k1.publicKey, sigs: [] });
  // The second key is added with an ML-DSA signature rather than Ed25519.
  await send(A, "add_root_key", { mldsa_pk: k2.publicKey, sigs: mlSigs(addRootKeyDigest(vaultA, k2.publicKey, await nonce()), [[0, k0]]) });
  await send(A, "set_root_threshold", { threshold: 2, sigs: [] });
  let st = await read(A, "get_status");
  expect(st.root_key_count === 3 && st.root_threshold === 2, "2-of-3 root");
  ok("vault root is now 2-of-3");

  step("Appoint three ML-DSA guardians, threshold 2 (feature: guardians)");
  await send(A, "set_guardians", { guardian_pks: [g0.publicKey, g1.publicKey, g2.publicKey], threshold: 2, sigs: [] });

  step("Registry attestation before the lock (feature: quantum readiness registry)");
  let att = (await send(registry, "attest", { vault: vaultA })).result;
  expect(att.quantum_locked === false && att.root_threshold === 2 && att.guardian_count === 3, "attestation reflects hybrid 2-of-3");
  expect((await read(registry, "is_quantum_safe", { address: vaultA })) === false, "not quantum safe yet");
  expect((await read(registry, "is_quantum_safe", { address: rootKp.publicKey() })) === false, "a G-account is never quantum safe");
  ok("attested: hybrid, 2-of-3 root, 3 guardians; is_quantum_safe == false");

  step("Quantum Lock, then a 2-of-3 ML-DSA-65 transfer");
  await send(A, "quantum_lock");
  await mustRevert(A, "execute_root_transfer", { token: sac, to: merchant, amount: stroops(10), sigs: [] }, VAULT_ERR, "QuantumLocked");
  let digest = rootTransferDigest(vaultA, sac, merchant, stroops(10), await nonce());
  await mustRevert(A, "execute_root_transfer", { token: sac, to: merchant, amount: stroops(10), sigs: mlSigs(digest, [[0, k0]]) }, VAULT_ERR, "ThresholdNotMet");
  await send(A, "execute_root_transfer", { token: sac, to: merchant, amount: stroops(10), sigs: mlSigs(digest, [[0, k0], [2, k2]]) });
  ok("10 XLM moved with signatures from root keys 0 and 2");
  await mustRevert(A, "execute_passkey_transfer", { token: sac, to: merchant, amount: stroops(3), assertion: webauthnAssertion(pass.privateKey, passkeyTransferDigest(vaultA, sac, merchant, stroops(3), await nonce())) }, VAULT_ERR, "QuantumLocked");

  step("Registry now reports the vault quantum-safe");
  expect((await read(registry, "is_quantum_safe", { address: vaultA })) === true, "live check true after lock");
  expect((await read(registry, "is_quantum_safe", { address: vaultB })) === false, "Vault B is still hybrid");
  att = (await send(registry, "attest", { vault: vaultA })).result;
  expect(att.quantum_locked === true, "snapshot updated");
  ok("is_quantum_safe(Vault A) == true, is_quantum_safe(Vault B) == false");

  step("Guardian freeze, recovery and unfreeze after Quantum Lock (feature: emergency freeze)");
  await send(A, "freeze", { sigs: mlSigs(freezeDigest(vaultA, await nonce()), [[1, g1]]) });
  ok("one guardian froze the vault");
  digest = rootTransferDigest(vaultA, sac, merchant, stroops(5), await nonce());
  await mustRevert(A, "execute_root_transfer", { token: sac, to: merchant, amount: stroops(5), sigs: mlSigs(digest, [[0, k0], [1, k1]]) }, VAULT_ERR, "Frozen");
  await mustRevert(Aagent, "execute_agent_transfer", { agent: agentKp.publicKey(), token: sac, to: merchant, amount: stroops(1) }, VAULT_ERR, "Frozen");
  await mustRevert(A, "unfreeze", { sigs: mlSigs(unfreezeDigest(vaultA, await nonce()), [[0, g0]]) }, VAULT_ERR, "ThresholdNotMet");
  const newRoot = mlKey();
  await send(A, "guardian_recover", { new_root_pk: newRoot.publicKey, sigs: mlSigs(guardianRecoverDigest(vaultA, newRoot.publicKey, await nonce()), [[0, g0], [2, g2]]) });
  await send(A, "unfreeze", { sigs: mlSigs(unfreezeDigest(vaultA, await nonce()), [[0, g0], [1, g1]]) });
  st = await read(A, "get_status");
  expect(!st.frozen && st.root_key_count === 1 && hexOf(st.mldsa_pk_hash) === hexOf(sha256(newRoot.publicKey)), "root replaced, vault unfrozen");
  digest = rootTransferDigest(vaultA, sac, merchant, stroops(5), await nonce());
  await mustRevert(A, "execute_root_transfer", { token: sac, to: merchant, amount: stroops(5), sigs: mlSigs(digest, [[0, k0]]) }, VAULT_ERR, "InvalidMldsaSignature");
  await send(A, "execute_root_transfer", { token: sac, to: merchant, amount: stroops(5), sigs: mlSigs(digest, [[0, newRoot]]) });
  ok("guardians installed a new root key; the old key is refused, the new key moves funds");

  step(`Governed fleet upgrade: 2 admins, ${TIMELOCK_SECS}s timelock, canary first (feature: staged upgrades)`);
  await send(factoryAdmin, "configure_governance", { caller: admin.publicKey(), admins: [admin.publicKey(), admin2.publicKey()], threshold: 2, timelock_secs: BigInt(TIMELOCK_SECS) });
  await mustRevert(factoryAdmin, "upgrade_fleet", { new_vault_wasm_hash: Buffer.from(d.vaultWasmV2Hash, "hex") }, FACTORY_ERR, "GovernanceRequired");
  await send(factoryAdmin, "propose_upgrade", { caller: admin.publicKey(), new_vault_wasm_hash: Buffer.from(d.vaultWasmV2Hash, "hex") });
  await mustRevert(factoryAdmin, "canary_upgrade", { caller: admin.publicKey(), vault: vaultA }, FACTORY_ERR, "NotEnoughApprovals");
  await send(factoryAdmin2, "approve_upgrade", { caller: admin2.publicKey() });
  await send(factoryAdmin2, "canary_upgrade", { caller: admin2.publicKey(), vault: vaultA });
  const [vA, vB] = [Number(await read(A, "version")), Number(await read(B, "version"))];
  expect(vA === 2 && vB === 1, `canary only: A=${vA} B=${vB}`);
  expect((await read(A, "get_status")).channel === "bastione-vault-canary", "Vault A on canary channel");
  ok("canary: Vault A runs v2 on the canary channel, Vault B still runs v1");
  const proposal = await read(factoryAdmin, "get_proposal");
  if (BigInt(Math.floor(Date.now() / 1000)) < BigInt(proposal.eta)) {
    await mustRevert(factoryAdmin, "execute_upgrade", { caller: admin.publicKey() }, FACTORY_ERR, "TimelockNotElapsed");
  }
  const wait = Number(BigInt(proposal.eta) - BigInt(Math.floor(Date.now() / 1000))) + 8;
  if (wait > 0) {
    console.log(`   … waiting ${wait}s for the timelock`);
    await sleep(wait * 1000);
  }
  await send(factoryAdmin, "execute_upgrade", { caller: admin.publicKey() });
  const [fA, fB] = [Number(await read(A, "version")), Number(await read(B, "version"))];
  expect(fA === 2 && fB === 2, `fleet at v2: A=${fA} B=${fB}`);
  const after = await read(A, "get_status");
  expect(after.channel === "bastione-vault", "Vault A back on the stable channel");
  expect(BigInt(after.nonce) === (await nonce()) && after.quantum_locked === true, "vault state survived the upgrade");
  ok("fleet executed after the timelock: Vault A and Vault B both report version() == 2");

  console.log("\n🎉 All steps verified on Stellar Testnet.");
}

main().catch((err) => {
  console.error("\n❌ E2E failed:", err);
  process.exit(1);
});
