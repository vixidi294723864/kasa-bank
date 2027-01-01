import { expect, it } from "vitest";
import { buildSchedule, chargeDueInstallments, ensureBankExtras, tellerCash, type Loan } from "../bank";
import { buildInitialState } from "../initial";

const now = new Date("2027-04-01T12:00:00Z");

function setup(count = 1) {
  const state = buildInitialState(now);
  ensureBankExtras(state, now);
  const bank = state.accounts.find(a => a.ownerType === "bank")!;
  const branch = state.cashPoints!.find(p => p.id === "cash_branch")!;
  const bankStart = bank.balance;
  const branchStart = branch.balance;
  const account = { ...bank, id: "personal", ownerType: "client" as const, ownerId: "client",
    kind: "personal" as const, balance: 0, number: "123" };
  state.accounts.push(account);
  for (let i = 0; i < count; i++) {
    state.loans.push({
      id: "loan" + i, clientId: account.ownerId, accountId: account.id, status: "approved",
      currency: "PLN", installments: buildSchedule(10000, 0, 1, new Date("2027-01-01T12:00:00Z")),
    } as Loan);
  }
  chargeDueInstallments(state, now);
  const deposit = (amount: number) => tellerCash(state, {
    tellerId: "teller", accountId: account.id, amount, kind: "deposit",
  }, now);
  return { state, account, deposit, bankIn: () => bank.balance - bankStart, branchIn: () => branch.balance - branchStart };
}

it("wpłata 100 zł pokrywa −100 zł i kolejne przeliczenia zachowują nadwyżkę", () => {
  const { state, account, deposit, bankIn, branchIn } = setup();
  expect(account.balance).toBe(-10000);
  deposit(10000);
  expect(account.balance).toBe(0);
  expect(state.loans[0].installments[0].status).toBe("paid");
  chargeDueInstallments(state, now);
  deposit(15000);
  chargeDueInstallments(state, now);
  expect(account.balance).toBe(15000);
  expect(bankIn()).toBe(10000);
  expect(branchIn()).toBe(15000);
  expect(state.txs.filter(tx => tx.type === "loan_repay").map(tx => tx.amount)).toEqual([10000]);
});

it("rozlicza częściowe wpłaty po kolei, jedna wpłata może pokryć dwa debety", () => {
  const { state, account, deposit, bankIn, branchIn } = setup(2);
  deposit(3500);
  chargeDueInstallments(state, now);
  expect(state.loans.map(l => l.defaultedAmount)).toEqual([6500, 10000]);
  deposit(7000);
  chargeDueInstallments(state, now);
  expect(state.loans.map(l => l.defaultedAmount)).toEqual([0, 9500]);
  expect(account.balance).toBe(-9500);
  deposit(10000);
  chargeDueInstallments(state, now);
  expect(state.loans.every(l => l.status === "paid")).toBe(true);
  expect(bankIn()).toBe(20000);
  expect(branchIn()).toBe(500);
  expect(account.balance).toBe(500);
});

it.each(["brak wpisu", "inna waluta", "inny właściciel", "niespójna kwota", "duplikat"])("pomija niepewny debet (%s)", reason => {
  const { state, account, deposit, bankIn, branchIn } = setup();
  if (reason === "brak wpisu") state.txs = [];
  if (reason === "inna waluta") account.currency = "EUR";
  if (reason === "inny właściciel") state.loans[0].clientId = "other";
  if (reason === "niespójna kwota") account.balance = -8000;
  if (reason === "duplikat") state.txs.push({ ...state.txs[0], id: "duplicate" });
  account.negativeCovered = 50000;
  const before = structuredClone(state.loans);
  deposit(8000);
  chargeDueInstallments(state, now);
  expect(state.loans).toEqual(before);
  expect(bankIn()).toBe(0);
  expect(branchIn()).toBe(8000);
});
