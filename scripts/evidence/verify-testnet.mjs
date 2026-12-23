// Keyless check of everything the README says is on Stellar Testnet.
//   node scripts/evidence/verify-testnet.mjs
// Prints one line per item and exits non-zero if any check fails.
import { EXPLORER, addr, contractExists, deployment, e2e, hex, horizonTx, readFleet, readText, view, wasmSize } from "./lib.mjs";

let passed = 0;
let failed = 0;
const check = (ok, label, link = "") => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${label}${link ? `  ${link}` : ""}`);
};

console.log("Contracts deployed");
for (const [name, id] of [
  ["bastione-mldsa-verifier", deployment.verifierId],
  ["bastione-policy", deployment.policyId],
  ["bastione-factory", deployment.factoryId],
  ["bastione-registry", deployment.registryId],
]) {
  check(await contractExists(id), `${name} exists`, `${EXPLORER}/contract/${id}`);
}

console.log("\nVault code uploaded");
for (const [name, hash] of [["vault v1", deployment.vaultWasmV1Hash], ["vault v2", deployment.vaultWasmV2Hash]]) {
  const size = await wasmSize(hash);
  check(size !== null, `${name} WASM ${hash.slice(0, 8)}… is on the network${size ? ` (${size} bytes)` : ""}`);
}

console.log("\nFactory and fleet (live reads)");
const current = hex(await view(deployment.factoryId, "current_wasm_hash"));
check(
  current === deployment.vaultWasmV1Hash || current === deployment.vaultWasmV2Hash,
  `factory's shared executable reference is a published vault hash (${current.slice(0, 8)}…)`,
);
const fleet = await readFleet();
check(fleet.length > 0, `factory lists ${fleet.length} deployed vault(s)`);
const expectedVersion = current === deployment.vaultWasmV2Hash ? 2 : 1;
check(
  fleet.every((v) => v.version === expectedVersion),
  `every vault reports version ${expectedVersion}, the code the factory points at`,
);
check(
  fleet.every((v) => v.registrySaysQuantumSafe === v.quantumLocked),
  `registry is_quantum_safe matches each vault's own lock state (${fleet.filter((v) => v.quantumLocked).length} locked, ${fleet.filter((v) => !v.quantumLocked).length} hybrid)`,
);
const locked = fleet.filter((v) => v.quantumLocked && !v.frozen);
check(
  locked.every((v) => v.classicalTransferError === 3),
  `${locked.filter((v) => v.classicalTransferError === 3).length} of ${locked.length} quantum-locked vault(s) refuse a transfer by the classical Ed25519 key (simulated now, error 3 QuantumLocked)`,
);
check((await view(deployment.registryId, "is_quantum_safe", addr(deployment.adminAddress))) === false, "registry reports an ordinary Ed25519 account as not quantum-safe");

console.log("\nEnd-to-end run transactions");
for (const t of e2e.transactions) {
  const tx = await horizonTx(t.hash);
  check(Boolean(tx?.successful), `${t.hash.slice(0, 8)}…  ${t.step}`, `${EXPLORER}/tx/${t.hash}`);
}

console.log("\nCopies agree");
const ids = [deployment.verifierId, deployment.policyId, deployment.factoryId, deployment.registryId, deployment.vaultWasmV1Hash, deployment.vaultWasmV2Hash];
const readme = readText("README.md");
const config = readText("apps/web/src/config.ts");
check(ids.every((id) => readme.includes(id)), "README lists the same contract IDs and hashes as deployments.testnet.json");
check(ids.every((id) => config.includes(id)), "the app's built-in deployment matches deployments.testnet.json");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
