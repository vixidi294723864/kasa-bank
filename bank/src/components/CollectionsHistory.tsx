import type { Account, AuditEntry, Currency, Tx } from "../lib/bank";
import { fmtCur, fmtDateTime } from "../lib/format";

type Amount = { amount: number; currency: Currency };

export type CollectionsAccountingDetails = {
  actions: ( { label: string } & (
    | { kind: "account" | "deposit"; sourceId: string; debit: Amount }
    | { kind: "fx"; sourceId: string; debit: Amount; proceeds: Amount }
    | { kind: "block"; sourceId: string }
  ))[];
  bankReceipts: Amount[];
  remainingDebt: Amount;
};

export function CollectionsHistory({ auditLog, transactions, accounts, detailsByAuditId }: {
  auditLog: readonly AuditEntry[];
  transactions: readonly Tx[];
  accounts: readonly Account[];
  detailsByAuditId?: ReadonlyMap<string, CollectionsAccountingDetails>;
}) {
  const history = auditLog.filter(entry => entry.action === "loan_foreclosure" || entry.action === "loan_default");
  const displayAmount = ({ amount, currency }: Amount) => fmtCur(amount, currency);

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-bold text-slate-900">Historia windykacji</h3>
      <p className="text-sm text-slate-600">Historia obejmuje zdarzenia dostępne w dzienniku audytu.</p>
      {history.length === 0 && <p className="text-sm text-slate-600">Brak zdarzeń w dostępnym dzienniku.</p>}
      {history.map(entry => {
        const details = detailsByAuditId?.get(entry.id);
        const title = "Przejście kredytu " + entry.target + " na saldo ujemne";
        const legacyTitles = ["a", "b", "c"].map(mode => "Windykacja kredytu " + entry.target + " (tryb " + mode + ")");
        const related = transactions.filter(tx => tx.type === "loan_default" && tx.createdAt === (entry.bankAt || entry.at) &&
          (tx.ref === entry.id || (entry.action === "loan_default" ? tx.title === title : legacyTitles.includes(tx.title))));
        const status = entry.result === "ok" ? "Zakończona (wg audytu)" :
          entry.result === "partial" ? "Częściowa (wg audytu)" : entry.result;
        return (
          <details key={entry.id} className="rounded-lg border border-slate-200 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{fmtDateTime(entry.bankAt || entry.at)} · {status} · {entry.target}</summary>
            <div className="mt-2 space-y-2">
              {entry.reason && <p>{entry.reason}</p>}
              {details ? (
                <>
                  <ul className="list-disc pl-5">
                    {details.actions.map((action, index) => (
                      <li key={index}>
                        {action.label} ({action.sourceId})
                        {"debit" in action && " · " + displayAmount(action.debit)}
                        {action.kind === "fx" && " → " + displayAmount(action.proceeds)}
                      </li>
                    ))}
                  </ul>
                  <p>Wpłaty na kasę banku · {details.bankReceipts.map(displayAmount).join(", ") || "brak wpłat"}</p>
                  <p>Pozostały dług · {displayAmount(details.remainingDebt)}</p>
                </>
              ) : (
                <p>Brak szczegółów księgowania. Pobrania z aktywów, blokady, wpłaty na kasę banku i pozostały dług nie są potwierdzone w tym wpisie.</p>
              )}
              {related.length > 0 && (
                <ul className="list-disc pl-5">
                  {related.map(tx => (
                    <li key={tx.id}>
                      Zbiorczy zapis · {tx.title} · rachunek {accounts.find(account => account.id === tx.accountId)?.name ?? tx.accountId}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
        );
      })}
    </section>
  );
}
