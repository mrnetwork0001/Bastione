// Reads the Testnet deployment and the end-to-end run's transactions, read-only,
// and prints the figures the README reports.
//   node scripts/evidence/stats.mjs > docs/evidence/testnet.json
import { deployment, e2e, hex, horizonTx, readFleet, server, view, wasmSize } from "./lib.mjs";

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
const xlm = (stroops) => Number((stroops / 1e7).toFixed(7));

const latest = await server.getLatestLedger();
const fleet = await readFleet();
const governance = await view(deployment.factoryId, "get_governance");

const txs = [];
for (const t of e2e.transactions) {
  const tx = await horizonTx(t.hash);
  txs.push({
    step: t.step,
    hash: t.hash,
    successful: Boolean(tx?.successful),
    ledger: tx?.ledger ?? null,
    closedAt: tx?.created_at ?? null,
    feeStroops: tx ? Number(tx.fee_charged) : null,
  });
}
const fees = txs.map((t) => t.feeStroops).filter((f) => f !== null).sort((a, b) => a - b);
const times = txs.map((t) => t.closedAt).filter(Boolean).sort();
const fee = (needle) => {
  const hit = txs.filter((t) => t.step.includes(needle) && t.feeStroops !== null);
  return hit.length ? { step: hit[0].step, hashes: hit.map((t) => t.hash), feeXlm: hit.map((t) => xlm(t.feeStroops)) } : null;
};

console.log(
  JSON.stringify(
    {
      readAt: new Date().toISOString(),
      network: "Stellar Testnet",
      latestLedger: latest.sequence,
      deployment: {
        contracts: 4,
        vaultWasmBytes: { v1: await wasmSize(deployment.vaultWasmV1Hash), v2: await wasmSize(deployment.vaultWasmV2Hash) },
        factoryCurrentWasmHash: hex(await view(deployment.factoryId, "current_wasm_hash")),
        governance: { admins: governance.admins.length, threshold: Number(governance.threshold), timelockSecs: Number(governance.timelock_secs) },
      },
      fleet: {
        note: "Every vault on this factory was deployed by our own test and demo runs.",
        vaults: fleet.length,
        quantumLocked: fleet.filter((v) => v.quantumLocked).length,
        hybrid: fleet.filter((v) => !v.quantumLocked).length,
        frozen: fleet.filter((v) => v.frozen).length,
        thresholdRoots: fleet.filter((v) => v.rootThreshold > 1).length,
        withGuardians: fleet.filter((v) => v.guardians > 0).length,
        withAgents: fleet.filter((v) => v.agents > 0).length,
        versions: Object.fromEntries([...new Set(fleet.map((v) => v.version))].map((n) => [`v${n}`, fleet.filter((v) => v.version === n).length])),
        lockedVaultsRefusingClassicalKey: fleet.filter((v) => v.quantumLocked && !v.frozen && v.classicalTransferError === 3).length,
        registryAgreesWithVault: fleet.filter((v) => v.registrySaysQuantumSafe === v.quantumLocked).length,
        attested: Number(await view(deployment.registryId, "count")),
        list: fleet,
      },
      e2eRun: {
        note: e2e.note,
        transactions: txs.length,
        successful: txs.filter((t) => t.successful).length,
        firstClosedAt: times[0] ?? null,
        lastClosedAt: times[times.length - 1] ?? null,
        feeXlm: { n: fees.length, min: xlm(fees[0]), median: xlm(quantile(fees, 0.5)), p90: xlm(quantile(fees, 0.9)), max: xlm(fees[fees.length - 1]), total: xlm(fees.reduce((a, b) => a + b, 0)) },
        feeByStep: {
          deployVault: fee("Deploy Vault A"),
          agentTransfer: fee("Agent sends 25 XLM"),
          paidCallWithReceipt: fee("Paid call"),
          passkeyTransfer: fee("Register a passkey"),
          quantumLock: fee("Quantum Lock"),
          mldsaTwoSignatureTransfer: fee("signed by root keys 0 and 2"),
          guardianFreeze: fee("One guardian freezes"),
          canaryUpgrade: fee("Canary upgrade"),
          fleetUpgrade: fee("Execute after the timelock"),
        },
        list: txs,
      },
    },
    null,
    2,
  ),
);
