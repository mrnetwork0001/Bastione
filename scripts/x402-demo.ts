#!/usr/bin/env node
/**
 * x402-style paid API call, settled through a Bastione vault.
 *
 *   pnpm demo:x402
 *
 * A local HTTP server sells one resource. The flow:
 *   1. agent  GET /report                  -> 402 Payment Required + a payment request
 *   2. agent  vault.execute_agent_payment  -> pays the merchant under the spending
 *                                             policy and records the receipt hash
 *                                             on-chain in the same transaction
 *   3. agent  GET /report + X-PAYMENT      -> server reads the receipt from the vault
 *                                             on-chain and returns 200 with the data
 *
 * The receipt hash commits to the server's request (resource, payee, asset,
 * amount, one-time nonce), so the server needs no trust in the agent: it
 * checks the chain. This follows the HTTP 402 request/response shape of x402;
 * it settles through the vault contract and is not connected to an x402
 * facilitator service.
 *
 * Self-contained: it funds fresh Testnet accounts and deploys its own vault
 * from the factory in deployments.testnet.json.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { Client, KeypairSigner } from "@stellar/stellar-sdk/contract";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { hexOf, receiptHash } from "../apps/web/src/lib/digest.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const PORT = Number(process.env.PORT ?? 4020);
const PRICE = 20_000_000n; // 2 XLM
const SAC = Asset.native().contractId(PASSPHRASE);

const clientFor = (contractId: string, signer?: Keypair): Promise<any> =>
  Client.from({
    contractId,
    networkPassphrase: PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey: signer?.publicKey(),
    signTransaction: signer ? new KeypairSigner(signer, PASSPHRASE) : undefined,
  });

async function send(client: any, method: string, args: Record<string, unknown>) {
  const tx = await client[method](args);
  if (tx.simulation?.error) throw new Error(`${method} would revert: ${String(tx.simulation.error).split("\n")[0]}`);
  const sent = await tx.signAndSend();
  return { hash: sent.sendTransactionResponse?.hash ?? "", result: sent.result };
}

async function fund(address: string) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`);
  if (!res.ok && res.status !== 400) throw new Error(`Friendbot failed: ${res.status}`);
  for (let i = 0; i < 12; i++) {
    if ((await fetch(`https://horizon-testnet.stellar.org/accounts/${address}`)).ok) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

// --- The merchant's server ---------------------------------------------------
function startMerchant(merchant: string) {
  const issued = new Map<string, { resource: string; payTo: string; asset: string; amount: string; nonce: string }>();
  const server = http.createServer(async (req, res) => {
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.url !== "/report") return json(404, { error: "not found" });
    const resource = `http://localhost:${PORT}/report`;

    const header = req.headers["x-payment"];
    if (typeof header !== "string") {
      const request = { resource, payTo: merchant, asset: SAC, amount: PRICE.toString(), nonce: hexOf(crypto.getRandomValues(new Uint8Array(12))) };
      issued.set(hexOf(receiptHash(request)), request);
      return json(402, { error: "payment required", scheme: "bastione-vault-receipt", network: "stellar-testnet", request });
    }

    try {
      const payment = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { vault: string; receiptHash: string };
      const request = issued.get(payment.receiptHash);
      if (!request) return json(402, { error: "unknown or already used payment request" });

      // Verify on-chain: the vault must hold this receipt, for this payee and amount.
      const vault = await clientFor(payment.vault);
      const receipt = (await vault.get_receipt({ receipt_hash: Buffer.from(payment.receiptHash, "hex") })).result;
      if (!receipt) return json(402, { error: "no such receipt on-chain" });
      if (receipt.to !== request.payTo || receipt.token !== request.asset || BigInt(receipt.amount) < BigInt(request.amount)) {
        return json(402, { error: "receipt does not match the payment request" });
      }
      issued.delete(payment.receiptHash); // one delivery per payment
      return json(200, { report: "Q4 treasury risk report", paidBy: receipt.agent, amountStroops: String(receipt.amount), ledger: receipt.ledger });
    } catch (err) {
      return json(400, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  return new Promise<http.Server>((resolve) => server.listen(PORT, () => resolve(server)));
}

async function main() {
  const d = JSON.parse(fs.readFileSync(path.join(root, "deployments.testnet.json"), "utf8"));
  const rootKp = Keypair.random();
  const agentKp = Keypair.random();
  const merchant = Keypair.random().publicKey();

  console.log("Setting up: funding accounts and deploying a vault…");
  await Promise.all([fund(rootKp.publicKey()), fund(agentKp.publicKey())]);
  const { publicKey } = ml_dsa65.keygen(crypto.getRandomValues(new Uint8Array(32)));
  const factory = await clientFor(d.factoryId, rootKp);
  const vaultId = String((await send(factory, "deploy_vault", { salt: crypto.getRandomValues(new Uint8Array(32)), ed25519_root: rootKp.publicKey(), mldsa_root_pk: publicKey })).result);
  await send(await clientFor(SAC, rootKp), "transfer", { from: rootKp.publicKey(), to: vaultId, amount: 500_000_000n });
  await send(await clientFor(vaultId, rootKp), "add_agent", {
    agent: agentKp.publicKey(),
    daily_limit: 100_000_000n,
    per_tx_limit: 50_000_000n,
    allowlist: [merchant],
    valid_until: BigInt(Math.floor(Date.now() / 1000) + 900),
    categories: [{ name: "api", limit: 30_000_000n, spent: 0n }],
    sigs: [],
  });
  console.log(`  vault ${vaultId}`);
  console.log(`  agent ${agentKp.publicKey()} — 15 minute session, "api" budget 3 XLM/day\n`);

  const server = await startMerchant(merchant);
  const url = `http://localhost:${PORT}/report`;
  try {
    console.log(`1. GET ${url}`);
    const first = await fetch(url);
    const challenge = await first.json();
    if (first.status !== 402) throw new Error(`expected 402, got ${first.status}`);
    console.log(`   ← 402 Payment Required: ${Number(challenge.request.amount) / 1e7} XLM to ${challenge.request.payTo.slice(0, 8)}…`);

    console.log("2. Pay through the vault and record the receipt on-chain");
    const hash = receiptHash(challenge.request);
    const vaultAsAgent = await clientFor(vaultId, agentKp);
    const pay = { agent: agentKp.publicKey(), token: challenge.request.asset, to: challenge.request.payTo, amount: BigInt(challenge.request.amount), category: "api", receipt_hash: hash };
    const paid = await send(vaultAsAgent, "execute_agent_payment", pay);
    console.log(`   ✅ paid; receipt ${hexOf(hash).slice(0, 16)}… recorded`);
    console.log(`   🔗 https://stellar.expert/explorer/testnet/tx/${paid.hash}`);

    console.log(`3. GET ${url} with X-PAYMENT`);
    const proof = Buffer.from(JSON.stringify({ vault: vaultId, receiptHash: hexOf(hash) })).toString("base64");
    const second = await fetch(url, { headers: { "x-payment": proof } });
    const body = await second.json();
    if (second.status !== 200) throw new Error(`expected 200, got ${second.status}: ${JSON.stringify(body)}`);
    console.log(`   ← 200 OK: ${JSON.stringify(body)}`);

    console.log("4. Reuse the same payment proof");
    const third = await fetch(url, { headers: { "x-payment": proof } });
    if (third.status !== 402) throw new Error(`expected the reused proof to be refused, got ${third.status}`);
    console.log(`   ← 402: ${(await third.json()).error}`);

    console.log("5. A second 2 XLM call would pass 3 XLM/day for \"api\"");
    const next = (await (await fetch(url)).json()).request;
    const tx = await vaultAsAgent.execute_agent_payment({ ...pay, receipt_hash: receiptHash(next) });
    const sim = String(tx.simulation?.error ?? "");
    if (!/#20\)/.test(sim)) throw new Error(`expected ExceedsCategoryBudget, got: ${sim.split("\n")[0] || "success"}`);
    console.log("   ✅ refused on-chain: ExceedsCategoryBudget");

    console.log("\n🎉 Paid API call settled and verified through the vault.");
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error("\n❌ x402 demo failed:", err);
  process.exit(1);
});
