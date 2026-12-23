// Shared read-only helpers for the evidence scripts. No keys: every call is a
// ledger read, a simulation, or a public Horizon request.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Account, Address, Asset, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
export const readText = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

export const deployment = readJson("deployments.testnet.json");
export const e2e = readJson("docs/evidence/e2e-transactions.json");
export const PASSPHRASE = "Test SDF Network ; September 2015";
export const HORIZON = "https://horizon-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const server = new rpc.Server(deployment.rpcUrl);

export const hex = (v) => Buffer.from(v).toString("hex");
export const addr = (a) => new Address(a).toScVal();

/** Simulates a read-only contract call and returns its decoded result. Nothing is signed or sent. */
export async function view(contractId, method, ...args) {
  // The source only has to be a well-formed account for a simulation; this is the factory admin's public address.
  const source = new Account(deployment.adminAddress, "0");
  const tx = new TransactionBuilder(source, { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

/** True when the contract instance entry exists on the ledger. */
export async function contractExists(contractId) {
  try {
    await server.getContractData(contractId, xdr.ScVal.scvLedgerKeyContractInstance());
    return true;
  } catch {
    return false;
  }
}

/** Size in bytes of an uploaded WASM, or null when the network does not have it. */
export async function wasmSize(hashHex) {
  try {
    return (await server.getContractWasmByHash(hashHex, "hex")).length;
  } catch {
    return null;
  }
}

export async function horizonTx(hash) {
  const res = await fetch(`${HORIZON}/transactions/${hash}`);
  if (!res.ok) return null;
  return res.json();
}

/** Reads the fleet: every vault the factory deployed, with the status the vault itself reports. */
export async function readFleet() {
  const vaults = await view(deployment.factoryId, "list_vaults");
  const out = [];
  for (const vault of vaults) {
    const s = await view(vault, "get_status");
    const safe = await view(deployment.registryId, "is_quantum_safe", addr(vault));
    out.push({
      vault,
      version: Number(s.version),
      quantumLocked: Boolean(s.quantum_locked),
      frozen: Boolean(s.frozen),
      rootThreshold: Number(s.root_threshold),
      rootKeys: Number(s.root_key_count),
      guardians: Number(s.guardian_count),
      agents: Number(s.agent_count),
      registrySaysQuantumSafe: Boolean(safe),
      classicalTransferError: await classicalTransferError(vault),
    });
  }
  return out;
}

/**
 * Asks the network what a vault would do with a 1 XLM root transfer authorized
 * by the classical Ed25519 key (an empty ML-DSA signature list). Returns the
 * contract error code the simulation reverts with, or null if it would pass.
 * A quantum-locked vault must answer 3 (`QuantumLocked`).
 */
export async function classicalTransferError(vault) {
  try {
    await view(
      vault,
      "execute_root_transfer",
      addr(Asset.native().contractId(PASSPHRASE)),
      addr(deployment.adminAddress),
      nativeToScVal(10_000_000n, { type: "i128" }),
      xdr.ScVal.scvVec([]),
    );
    return null;
  } catch (err) {
    const m = String(err.message).match(/Error\(Contract, #(\d+)\)/);
    if (!m) throw err;
    return Number(m[1]);
  }
}
