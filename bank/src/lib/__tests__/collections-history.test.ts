import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CollectionsHistory } from "../../components/CollectionsHistory";
import type { AuditEntry, Tx } from "../bank";

it("pokazuje wpis i powiązany zapis bez zgadywania rozliczeń historycznych", () => {
  const at = "2039-12-06T12:00:00Z";
  const event: AuditEntry = { id: "audit", at, bankAt: at, actorId: "mgr", actorRole: "manager",
    action: "loan_foreclosure", target: "loan1", result: "ok", reason: "", ref: "loan1" };
  const debit: Tx = { id: "tx", accountId: "account", amount: -999, status: "done", type: "loan_default",
    title: "Windykacja kredytu loan1 (tryb a)", createdAt: at, counterparty: "Bank" };
  const unrelated: Tx = { ...debit, id: "other", title: "Windykacja kredytu loan10 (tryb a)" };
  const props = { auditLog: [event], transactions: [debit, unrelated], accounts: [] };
  const legacy = renderToStaticMarkup(createElement(CollectionsHistory, props));
  expect(legacy).toContain("<details");
  expect(legacy).toContain("Zakończona (wg audytu)");
  expect(legacy).toContain(debit.title);
  expect(legacy).not.toContain(unrelated.title);
  expect(legacy).toContain("Brak szczegółów księgowania");
  const detailed = renderToStaticMarkup(createElement(CollectionsHistory, {
    ...props, detailsByAuditId: new Map([["audit", {
      actions: [{ kind: "block", label: "Zablokowano kartę", sourceId: "card" }],
      bankReceipts: [{ amount: 500, currency: "PLN" }],
      remainingDebt: { amount: 0, currency: "PLN" },
    }]]),
  }));
  expect(detailed).toContain("Zablokowano kartę");
  expect(detailed).toContain("5,00 zł");
  expect(detailed).toContain("Pozostały dług");
});
