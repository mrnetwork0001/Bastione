#!/usr/bin/env node
/**
 * Standalone CLI Treasury Agent demo.
 *
 * The delegated agent signs and submits an `execute_agent_transfer` call.
 * The vault enforces the on-chain spending policy before moving funds.
 *
 * Usage:
 *   VAULT_ADDRESS=C... AGENT_SECRET=S... MERCHANT=G... AMOUNT=25 pnpm demo:agent
 *
 * Optional:
 *   TOKEN=C...     token contract id (defaults to native XLM SAC on testnet)
 *   RPC_URL=...    Soroban RPC endpoint
 */
import { Asset, Keypair, Networks, rpc } from "@stellar/stellar-sdk";
import { Client, KeypairSigner } from "@stellar/stellar-sdk/contract";

const RPC_URL = process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;

async function main() {
  const vault = process.env.VAULT_ADDRESS;
  const agentSecret = process.env.AGENT_SECRET;
  const merchant = process.env.MERCHANT;
  const amountXlm = Number(process.env.AMOUNT ?? "25");

  if (!vault || !agentSecret || !merchant) {
    console.error(
      "Usage: VAULT_ADDRESS=C... AGENT_SECRET=S... MERCHANT=G... [AMOUNT=25] pnpm demo:agent",
    );
    process.exit(1);
  }

  const agent = Keypair.fromSecret(agentSecret);
  const token = process.env.TOKEN ?? Asset.native().contractId(PASSPHRASE);
  const amount = BigInt(Math.round(amountXlm * 1e7));

  console.log(`Agent ${agent.publicKey()}`);
  console.log(`→ vault ${vault}`);
  console.log(`  send ${amountXlm} XLM to ${merchant}`);

  const client = await Client.from({
    contractId: vault,
    networkPassphrase: PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey: agent.publicKey(),
    signTransaction: new KeypairSigner(agent, PASSPHRASE),
  });

  const anyClient = client as unknown as Record<string, (a: Record<string, unknown>) => Promise<any>>;
  try {
    const tx = await anyClient.execute_agent_transfer({
      agent: agent.publicKey(),
      token,
      to: merchant,
      amount,
    });
    const sent = await tx.signAndSend();
    const hash = sent.sendTransactionResponse?.hash ?? "";
    console.log(`✅ Spend approved by policy — remaining daily allowance: ${Number(sent.result) / 1e7} XLM`);
    console.log(`   tx: ${hash}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const match = msg.match(/Error\(Contract,\s*#(\d+)\)/);
    console.log("❌ Spend rejected by on-chain policy");
    if (match) {
      const names: Record<string, string> = {
        "3": "ExceedsPerTxLimit",
        "4": "ExceedsDailyLimit",
        "5": "RecipientNotAllowed",
        "2": "AgentRevoked",
        "1": "PolicyNotFound",
      };
      console.log(`   error: ${names[match[1]] ?? `PolicyError#${match[1]}`} (code ${match[1]})`);
    } else {
      console.log(`   ${msg.split("\n")[0]}`);
    }
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
