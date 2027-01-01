import { describe, expect, it } from "vitest";
import { buildSchedule, chargeDueInstallments, ensureBankExtras, forgiveLoan, setLoanPenaltyPercent, tellerCash, type BankState } from "../bank";
import { buildInitialState } from "../initial";

function seeded(now: Date): BankState {
  const s = buildInitialState(now);
  s.clients.push({ id: "cli_a", name: "Anna Test", email: "anna@test.pl", password: "x", pin: "enc", phone: "" });
  ensureBankExtras(s, now);
  s.loanPenaltyPercent = 10;
  const pln = s.accounts.find((a) => a.ownerType === "client" && a.ownerId === "cli_a");
  if (!pln) {
    // create account manually
    s.accounts.push({ id: "acc_a", ownerId: "cli_a", ownerType: "client", kind: "personal", name: "Osobiste", number: "12102000010000000000000999", balance: 0, status: "active", createdAt: now.toISOString(), parentId: null, dailyLimit: null, currency: "PLN", negativeCovered: 0 });
  }
  const acc = s.accounts.find((a) => a.ownerType === "client" && a.ownerId === "cli_a")!;
  acc.balance = 0;
  // approved loan with one installment due in the past
  const loan = {
    id: "loan_test",
    clientId: "cli_a",
    accountId: acc.id,
    kind: "credit" as const,
    amount: 100000,
    ratePercent: 10,
    requestedRatePercent: 10,
    months: 1,
    purpose: "test",
    monthlyIncome: 500000,
    otherObligations: 0,
    maritalStatus: "single" as const,
    age: 30,
    dependents: 0,
    employmentType: "uop" as const,
    employmentYears: 5,
    assetsValue: 0,
    status: "approved" as const,
    rejectReason: "",
    createdBy: "teller",
    createdAt: now.toISOString(),
    decidedBy: "manager",
    decidedAt: now.toISOString(),
    disbursedAt: now.toISOString(),
    rateChanged: false,
    installments: buildSchedule(100000, 10, 1, new Date(now.getTime() - 10 * 86400000)),
    offerId: undefined,
    offerVersion: undefined,
    defaulted: false,
    defaultedAt: null,
    defaultedAmount: 0,
    forgiven: false,
    forgivenAt: null,
    forgivenBy: "",
    forgivenReason: "",
    forgivenAmount: 0,
  };
  // make due date in past
  loan.installments.forEach((i) => { i.dueDate = new Date(now.getTime() - 5 * 86400000).toISOString(); });
  s.loans.unshift(loan as any);
  return s;
}

describe("kary i saldo ujemne", () => {
  it("kara wynosi do 200% odsetek, powstaje po terminie i nie jest przeliczana", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const state = seeded(now);
    const installment = state.loans[0].installments[0];
    installment.dueDate = now.toISOString();
    expect(() => setLoanPenaltyPercent(state, { percent: 201 })).toThrow();
    expect(() => setLoanPenaltyPercent(state, { percent: -1 })).toThrow();
    setLoanPenaltyPercent(state, { percent: 200 });
    chargeDueInstallments(state, now);
    expect(installment.penaltyCharged).toBeFalsy();
    const afterDue = new Date(now.getTime() + 1);
    chargeDueInstallments(state, afterDue);
    expect(installment.penalty).toBe(2 * installment.interest);
    expect(installment.penaltyCharged).toBe(true);
    setLoanPenaltyPercent(state, { percent: 0 });
    chargeDueInstallments(state, afterDue);
    expect(installment.penalty).toBe(2 * installment.interest);
  });

  it("kara nie nalicza sie dwa razy", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = seeded(now);
    const loan = s.loans[0];
    chargeDueInstallments(s, now);
    const first = loan.installments[0].penalty ?? 0;
    expect(first).toBeGreaterThan(0);
    chargeDueInstallments(s, now);
    expect(loan.installments[0].penalty).toBe(first);
  });

  it("po terminie ostatniej raty tworzy saldo ujemne", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = seeded(now);
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.ownerId === "cli_a")!;
    const before = acc.balance;
    chargeDueInstallments(s, now);
    const loan = s.loans[0];
    expect(loan.status).toBe("defaulted");
    expect(acc.balance).toBeLessThan(before);
    expect(loan.defaultedAmount).toBeGreaterThan(0);
  });

  it("wplyw pokrywa saldo ujemne przed podniesieniem salda", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = seeded(now);
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.ownerId === "cli_a")!;
    chargeDueInstallments(s, now);
    const neg = acc.balance; // negative
    expect(neg).toBeLessThan(0);
    // deposit 15000 (150 zł) when negative 10000? use amount larger
    const deposit = 20000;
    tellerCash(s, { tellerId: "t1", accountId: acc.id, amount: deposit, kind: "deposit" }, now);
    expect(acc.balance).toBe(neg + deposit);
    expect(acc.negativeCovered).toBe(Math.min(deposit, -neg));
  });

  it("umorzenie zeruje dlug i dodaje wpis w audycie", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    const s = seeded(now);
    chargeDueInstallments(s, now);
    const loan = s.loans[0];
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.ownerId === "cli_a")!;
    const beforeBalance = acc.balance;
    const beforeAudit = (s.auditLog ?? []).length;
    forgiveLoan(s, { managerId: "mgr", loanId: loan.id, reason: "umorzenie testowe" }, now);
    expect(loan.status).toBe("forgiven");
    expect(loan.forgiven).toBe(true);
    expect((s.auditLog ?? []).length).toBeGreaterThan(beforeAudit);
    // balance restored by defaulted amount
    expect(acc.balance).toBe(beforeBalance + (loan.defaultedAmount ?? 0));
  });
});