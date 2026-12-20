import type { Workbench } from "../hooks/useWorkbench";
import { formatXlm, shortAddress } from "../lib/util";
import { Button, Card, Copyable } from "./ui";

function Party({
  role,
  address,
  balance,
  note,
  onFund,
  disabled,
}: {
  role: string;
  address: string | null;
  balance?: bigint;
  note: string;
  onFund?: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="kicker mb-1.5">{role}</div>
      {address ? (
        <Copyable value={address} display={shortAddress(address, 10, 6)} />
      ) : (
        <span className="mono text-[11px] text-slate-500">not configured</span>
      )}
      <div className="mt-1.5 flex items-center gap-2">
        {balance !== undefined && <span className="mono text-[11px] text-slate-300">{formatXlm(balance)} XLM</span>}
        {onFund && balance === 0n && (
          <Button variant="outline" size="sm" onClick={onFund} disabled={disabled}>
            Fund
          </Button>
        )}
      </div>
      <div className="mt-1 text-[11px] text-slate-500">{note}</div>
    </div>
  );
}

export function KeyStrip({ wb }: { wb: Workbench }) {
  const busy = Boolean(wb.busy);
  return (
    <Card className="px-5 py-4">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Party role={wb.walletConnected ? `Ed25519 root · ${wb.walletName}` : "Ed25519 root · demo key"} address={wb.operator.publicKey()} balance={wb.balances.operator} note="classical root, until Quantum Lock" onFund={() => wb.fund("operator")} disabled={busy} />
        <Party role="Delegated agent" address={wb.agent.publicKey()} balance={wb.balances.agent} note="spends only inside its policy" onFund={() => wb.fund("agent")} disabled={busy} />
        <Party role="Fleet admin 1" address={wb.admin?.publicKey() ?? null} note="from the deploy script" />
        <Party role="Fleet admin 2" address={wb.admin2.publicKey()} balance={wb.balances.admin2} note="second approver, governed upgrades" onFund={() => wb.fund("admin2")} disabled={busy} />
      </div>
      <p className="mt-4 border-t border-white/[0.08] pt-3 text-[11px] text-slate-500">
        {wb.walletConnected
          ? `The root is signed by ${wb.walletName}. The agent, second admin and ${wb.keyring.length} ML-DSA-65 key(s) are demo keys kept in this browser.`
          : `Testnet demo keys, generated in this browser and kept in localStorage, plus ${wb.keyring.length} ML-DSA-65 key(s). Never put real keys here.`}
      </p>
    </Card>
  );
}
