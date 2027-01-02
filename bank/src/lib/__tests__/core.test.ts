import { describe, expect, it } from "vitest";
import { buildInitialState } from "../initial";
import {
  ensureBankExtras,
  openAccount,
  payByCard,
  openCurrencyAccount,
  exchangeCurrency,
  fxQuote,
  saveTariff,
  activateTariff,
  activeTariff,
  saveOffer,
  openDeposit,
  processCardReports,
  settleKasaCash,
  warsawEndOfDay,
  type BankState,
} from "../bank";

function seeded(now: Date): BankState {
  const s = buildInitialState(now);
  s.clients.push({
    id: "cli_a",
    name: "Anna Test",
    email: "anna@test.pl",
    password: "x",
    pin: "enc",
    phone: "",
  });
  ensureBankExtras(s, now);
  const pln = openAccount(s, { clientId: "cli_a", kind: "personal" }, now).account;
  pln.balance = 100000;
  s.accounts.push({
    id: "acc_store",
    ownerId: "store_demo",
    ownerType: "store",
    kind: "business",
    name: "Sklep",
    number: "12102000010000000000000505",
    balance: 0,
    status: "active",
    createdAt: now.toISOString(),
    parentId: null,
    dailyLimit: null,
    currency: "PLN",
  });
  s.cards.push({
    id: "card_a",
    accountId: pln.id,
    clientId: "cli_a",
    number: "5160000011112222",
    barcode: "5901000000014",
    pin: "1234",
    limitSingle: 100000,
    limitDaily: 300000,
    active: true,
    virtual: true,
    createdAt: now.toISOString(),
    spentToday: 0,
    spentDay: "",
  });
  return s;
}

describe("rdzeń finansowy aktualizacji", () => {
  it("wymienia PLN→EUR i EUR→PLN z zachowaniem historii i bez ujemnego salda", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const pln = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    const eur = openCurrencyAccount(s, { clientId: "cli_a", currency: "EUR" }, now).account;
    const q1 = fxQuote("PLN", "EUR", now);
    const r1 = exchangeCurrency(s, { clientId: "cli_a", fromAccountId: pln.id, toAccountId: eur.id, amount: 10000, expectedDay: q1.day, expectedRate: q1.rate }, now);
    expect(r1.quote.received).toBeGreaterThan(0);
    expect(pln.balance).toBe(90000);
    expect(eur.balance).toBe(r1.quote.received);
    expect(s.exchanges?.length).toBe(1);
    const q2 = fxQuote("EUR", "PLN", now);
    const r2 = exchangeCurrency(s, { clientId: "cli_a", fromAccountId: eur.id, toAccountId: pln.id, amount: eur.balance, expectedDay: q2.day, expectedRate: q2.rate }, now);
    expect(eur.balance).toBe(0);
    expect(pln.balance).toBe(90000 + r2.quote.received);
    expect(() =>
      exchangeCurrency(s, { clientId: "cli_a", fromAccountId: pln.id, toAccountId: eur.id, amount: 99999999 }, now),
    ).toThrow(/Brak środków/);
    expect(() =>
      exchangeCurrency(s, { clientId: "cli_a", fromAccountId: pln.id, toAccountId: eur.id, amount: 100, expectedDay: "2026-12-31" }, now),
    ).toThrow(/Kurs/);
    // inny dzień = inny kurs (deterministyczny)
    expect(fxQuote("PLN", "EUR", new Date("2027-01-02T10:00:00Z")).rate).not.toBe(q1.rate);
  });

  it("taryfa domyślnie 0%, potem prowizja kartowa i raport dzienny", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    expect(activeTariff(s, now).cardFeePercent).toBe(0);
    const cardSale = payByCard(s, { cardNumber: "5160000011112222", pin: "1234", amount: 10000, title: "Zakup", receiptId: "rcp_1" }, now);
    expect(cardSale.amount).toBe(10000);
    expect(s.accounts.find((a) => a.ownerType === "store")!.balance).toBe(10000);
    expect(s.cardSales?.[0].fee).toBe(0);

    saveTariff(s, { cardFeePercent: 2, note: "test" }, "mgr", now);
    const draft = (s.tariffs ?? []).find((t) => t.status === "draft")!;
    activateTariff(s, { tariffId: draft.id }, "mgr", now);
    const nextDay = new Date("2027-01-02T10:00:00Z");
    payByCard(s, { cardNumber: "5160000011112222", pin: "1234", amount: 10000, title: "Zakup", receiptId: "rcp_2" }, nextDay);
    const store = s.accounts.find((a) => a.ownerType === "store")!;
    expect(store.balance).toBe(10000 + 9800);
    expect(s.accounts.find((a) => a.ownerType === "bank")!.balance).toBe(200);

    processCardReports(s, nextDay);
    expect(s.cardReports?.some((r) => r.day === "2027-01-01" && r.gross === 10000 && r.fee === 0)).toBe(true);
    expect(s.cardReports?.some((r) => r.day === "2027-01-02")).toBe(false);
    processCardReports(s, new Date("2027-01-03T10:00:00Z"));
    expect(s.cardReports?.filter((r) => r.day === "2027-01-02").length).toBe(1);
    processCardReports(s, new Date("2027-01-03T11:00:00Z"));
    expect(s.cardReports?.filter((r) => r.day === "2027-01-02").length).toBe(1);
  });

  it("wersjonowana oferta zmienia nowe lokaty, stara umowa zachowuje warunki", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const pln = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    pln.balance = 1000000;
    openDeposit(s, { clientId: "cli_a", accountId: pln.id, amount: 100000, months: 12 }, now);
    const old = s.deposits[0];
    expect(old.ratePercent).toBe(6.5);
    saveOffer(s, { id: "dep_12m", kind: "deposit", name: "Lokata 12 mies. nowa", months: 12, minAmount: 10000, ratePercent: 7.25 }, "mgr", now);
    openDeposit(s, { clientId: "cli_a", accountId: pln.id, amount: 100000, months: 12 }, now);
    expect(s.deposits[0].ratePercent).toBe(7.25);
    expect(s.deposits[0].offerVersion).toBe(2);
    expect(s.deposits[1].ratePercent).toBe(6.5);
  });

  it("rozlicza gotówkę kasy raz po 23:59 czasu Warszawy i nie tworzy ujemnej wpłaty", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const store = s.accounts.find((a) => a.ownerType === "store")!;
    expect(warsawEndOfDay("2027-01-01").toISOString()).toBe("2027-01-01T22:59:59.999Z");
    expect(() => settleKasaCash(s, { storeId: "store_demo", day: "2027-01-01", cashIn: 10000, refunds: 0 }, now)).toThrow(/23:59/);
    const after = new Date("2027-01-01T23:00:00Z");
    const r = settleKasaCash(s, { storeId: "store_demo", day: "2027-01-01", cashIn: 10000, refunds: 2000 }, after);
    expect(r.amount).toBe(8000);
    expect(r.status).toBe("settled");
    expect(store.balance).toBe(7220);
    expect(s.txs[0].type).toBe("cash_settlement");
    const again = settleKasaCash(s, { storeId: "store_demo", day: "2027-01-01", cashIn: 10000, refunds: 2000 }, after);
    expect(again.id).toBe(r.id);
    expect(store.balance).toBe(7220);
    const negative = settleKasaCash(s, { storeId: "store_demo", day: "2027-01-02", cashIn: 500, refunds: 1000 }, new Date("2027-01-03T01:00:00Z"));
    expect(negative.status).toBe("discrepancy");
    expect(store.balance).toBe(7220);
  });

  it("rozliczenie ręczne wielokrotne, źródła bez duplikatów i podatek na rachunek podatkowy", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    ensureBankExtras(s, now);
    const store = s.accounts.find((a) => a.ownerType === "store")!;
    store.balance = 0;
    const tax = s.accounts.find((a) => a.ownerType === "tax")!;
    const taxBefore = tax.balance;
    const first = settleKasaCash(s, {
      storeId: "store_demo", day: "2027-01-01", cashIn: 10000, refunds: 0,
      receiptIds: ["rcp_1"], manual: true,
    }, now);
    expect(first.status).toBe("settled");
    expect(first.gross).toBe(10000);
    expect(first.tax).toBe(976);
    expect(first.net).toBe(9024);
    expect(store.balance).toBe(9024);
    expect(tax.balance).toBe(taxBefore + 976);
    const second = settleKasaCash(s, {
      storeId: "store_demo", day: "2027-01-01", cashIn: 5000, refunds: 1000,
      receiptIds: ["rcp_2"], refundIds: ["ref_1"], manual: true,
    }, now);
    expect(second.id).not.toBe(first.id);
    expect(second.gross).toBe(4000);
    expect(store.balance).toBe(9024 + (4000 - Math.round((4000 - Math.round((4000 * 23) / 123)) * 0.12)));
    const again = settleKasaCash(s, {
      storeId: "store_demo", day: "2027-01-01", cashIn: 10000, refunds: 0,
      receiptIds: ["rcp_1"], manual: true,
    }, now);
    expect(again.id).toBe(first.id);
    expect(store.balance).toBe(9024 + (4000 - Math.round((4000 - Math.round((4000 * 23) / 123)) * 0.12)));
    expect(() => settleKasaCash(s, {
      storeId: "store_demo", day: "2027-01-01", cashIn: 10000, refunds: 0,
      receiptIds: ["rcp_1", "rcp_3"], manual: true,
    }, now)).toThrow(/już rozliczona/);
    // Automat po 23:59 działa tylko po końcu dnia bankowego.
    const late = new Date("2027-01-01T23:00:00Z");
    expect(() => settleKasaCash(s, {
      storeId: "store_demo", day: "2027-01-02", cashIn: 1000, refunds: 0,
      receiptIds: ["rcp_auto"], manual: false,
    }, late)).toThrow(/23:59/);
    const auto = settleKasaCash(s, {
      storeId: "store_demo", day: "2027-01-01", cashIn: 1000, refunds: 0,
      receiptIds: ["rcp_auto"], manual: false,
    }, late);
    expect(auto.status).toBe("settled");
    expect(auto.txId).toBeTruthy();
  });
});
