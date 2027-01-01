import { describe, expect, it } from "vitest";
import { buildSchedule, chargeDueInstallments, ensureBankExtras, transfer, type BankState } from "../bank";
import { buildInitialState } from "../initial";

function seeded(now: Date): BankState {
  const s = buildInitialState(now);
  s.clients.push({ id: "cli_a", name: "Anna Test", email: "anna@test.pl", password: "x", pin: "enc", phone: "" });
  ensureBankExtras(s, now);
  s.accounts.push({ id: "acc_pln", ownerId: "cli_a", ownerType: "client", kind: "personal", name: "PLN", number: "12102000010000000000000001", balance: 10000, status: "active", createdAt: now.toISOString(), parentId: null, dailyLimit: null, currency: "PLN", negativeCovered: 0 });
  s.accounts.push({ id: "acc_eur", ownerId: "cli_a", ownerType: "client", kind: "personal", name: "EUR", number: "12102000010000000000000002", balance: -5000, status: "active", createdAt: now.toISOString(), parentId: null, dailyLimit: null, currency: "EUR", negativeCovered: 0 });
  return s;
}

describe("waluty w kredytach i przelewach", () => {
  it("rata kredytu w EUR nie zmienia sie na zl", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = buildInitialState(now);
    s.clients.push({ id: "cli_a", name: "Anna Test", email: "anna@test.pl", password: "x", pin: "enc", phone: "" });
    ensureBankExtras(s, now);
    s.accounts.push({ id: "acc_eur", ownerId: "cli_a", ownerType: "client", kind: "personal", name: "EUR", number: "12102000010000000000000003", balance: 0, status: "active", createdAt: now.toISOString(), parentId: null, dailyLimit: null, currency: "EUR", negativeCovered: 0 });
    const acc = s.accounts.find((a) => a.id === "acc_eur")!;
    const loan: any = {
      id: "loan_eur",
      clientId: "cli_a",
      accountId: acc.id,
      kind: "credit",
      amount: 100000,
      currency: "EUR",
      ratePercent: 10,
      requestedRatePercent: 10,
      months: 1,
      purpose: "test",
      monthlyIncome: 500000,
      otherObligations: 0,
      maritalStatus: "single",
      age: 30,
      dependents: 0,
      employmentType: "uop",
      employmentYears: 5,
      assetsValue: 0,
      status: "approved",
      rejectReason: "",
      createdBy: "teller",
      createdAt: now.toISOString(),
      decidedBy: "manager",
      decidedAt: now.toISOString(),
      disbursedAt: now.toISOString(),
      rateChanged: false,
      installments: buildSchedule(100000, 10, 1, new Date(now.getTime() - 10 * 86400000)),
      defaulted: false,
      defaultedAt: null,
      defaultedAmount: 0,
      forgiven: false,
      forgivenAt: null,
      forgivenBy: "",
      forgivenReason: "",
      forgivenAmount: 0,
    };
    loan.installments.forEach((i: any) => { i.dueDate = new Date(now.getTime() - 5 * 86400000).toISOString(); });
    s.loans.unshift(loan);
    chargeDueInstallments(s, now);
    const l = s.loans[0];
    expect(l.currency).toBe("EUR");
    expect(l.defaultedAmount).toBe(l.installments[0].total + (l.installments[0].penalty ?? 0));
  });

  it("kara liczona od odsetek w walucie kredytu", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = buildInitialState(now);
    s.clients.push({ id: "cli_a", name: "Anna Test", email: "anna@test.pl", password: "x", pin: "enc", phone: "" });
    ensureBankExtras(s, now);
    s.loanPenaltyPercent = 10;
    s.accounts.push({ id: "acc_eur", ownerId: "cli_a", ownerType: "client", kind: "personal", name: "EUR", number: "12102000010000000000000004", balance: 0, status: "active", createdAt: now.toISOString(), parentId: null, dailyLimit: null, currency: "EUR", negativeCovered: 0 });
    const acc = s.accounts.find((a) => a.id === "acc_eur")!;
    const loan: any = {
      id: "loan_eur2",
      clientId: "cli_a",
      accountId: acc.id,
      kind: "credit",
      amount: 100000,
      currency: "EUR",
      ratePercent: 10,
      requestedRatePercent: 10,
      months: 1,
      purpose: "test",
      monthlyIncome: 500000,
      otherObligations: 0,
      maritalStatus: "single",
      age: 30,
      dependents: 0,
      employmentType: "uop",
      employmentYears: 5,
      assetsValue: 0,
      status: "approved",
      rejectReason: "",
      createdBy: "teller",
      createdAt: now.toISOString(),
      decidedBy: "manager",
      decidedAt: now.toISOString(),
      disbursedAt: now.toISOString(),
      rateChanged: false,
      installments: buildSchedule(100000, 10, 1, new Date(now.getTime() - 10 * 86400000)),
      defaulted: false,
      defaultedAt: null,
      defaultedAmount: 0,
      forgiven: false,
      forgivenAt: null,
      forgivenBy: "",
      forgivenReason: "",
      forgivenAmount: 0,
    };
    loan.installments.forEach((i: any) => { i.dueDate = new Date(now.getTime() - 5 * 86400000).toISOString(); });
    s.loans.unshift(loan);
    chargeDueInstallments(s, now);
    const inst = s.loans[0].installments[0];
    expect(inst.penalty).toBe(Math.round((inst.interest * 10) / 100));
  });

  it("przelew z przeliczeniem zapisuje dwie kwoty i kurs", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = seeded(now);
    const pln = s.accounts.find((a) => a.id === "acc_pln")!;
    const eur = s.accounts.find((a) => a.id === "acc_eur")!;
    transfer(s, { fromAccountId: pln.id, toNumber: eur.number, amount: 10000, title: "fx", targetAmount: 4200 }, now);
    expect(pln.balance).toBe(0);
    expect(eur.balance).toBe(-5000 + 4200);
    const outTx = s.txs.find((t) => t.type === "transfer_out")!;
    const inTx = s.txs.find((t) => t.type === "transfer_in")!;
    expect(outTx.sourceAmount).toBe(10000);
    expect(outTx.targetAmount).toBe(4200);
    expect(inTx.targetAmount).toBe(4200);
    expect(outTx.fxRate).toBeCloseTo(0.42, 5);
    expect(eur.negativeCovered).toBe(4200);
  });

  it("wplyw w zlotowkach nie kasuje salda ujemnego w EUR bez wymiany", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = seeded(now);
    const eur = s.accounts.find((a) => a.id === "acc_eur")!;
    const beforeCovered = eur.negativeCovered ?? 0;
    expect(() => transfer(s, { fromAccountId: s.accounts.find((a) => a.id === "acc_pln")!.id, toNumber: eur.number, amount: 1000, title: "bez fx" }, now)).toThrow();
    expect(eur.negativeCovered ?? 0).toBe(beforeCovered);
  });
});
