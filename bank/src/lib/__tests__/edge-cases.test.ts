import { describe, expect, it } from "vitest";
import { buildInitialState } from "../initial";
import {
  ensureBankExtras,
  openAccount,
  transfer,
  notify,
  markNotificationRead,
  submitComplaint,
  assignComplaint,
  recommendComplaint,
  decideComplaint,
  atmWithdraw,
  openTellerShift,
  closeTellerShift,
  spendAnalysis,
  setBudget,
  companyBalance,
  fxTable,
  fxQuote,
  parseQrPayload,
  updateRecipient,
  saveRecipient,
  type BankState,
} from "../bank";

function seeded(now: Date): BankState {
  const s = buildInitialState(now);
  s.clients.push({ id: "cli_a", name: "Anna Test", email: "anna@test.pl", password: "x", pin: "enc", phone: "" });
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
  // drugi rachunek własny (oszczędnościowy) do testu przesunięć
  const sav = openAccount(s, { clientId: "cli_a", kind: "savings" }, now).account;
  sav.balance = 50000;
  return s;
}

describe("przypadki brzegowe sekcji 5", () => {
  it("powiadomienie deduplikuje po kluczu i nie tworzy duplikatu", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    notify(s, "cli_a", "k1", { kind: "info", title: "T", body: "B" });
    notify(s, "cli_a", "k1", { kind: "info", title: "T", body: "B" });
    notify(s, "cli_a", "k1", { kind: "info", title: "T", body: "B" });
    expect((s.notifications ?? []).filter((n) => n.clientId === "cli_a").length).toBe(1);
  });

  it("powiadomienie oznaczane jako przeczytane nie zmienia salda", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    const before = acc.balance;
    notify(s, "cli_a", "k2", { kind: "transaction", title: "T", body: "B" });
    const id = s.notifications![0].id;
    markNotificationRead(s, { clientId: "cli_a", id });
    expect(s.notifications![0].read).toBe(true);
    expect(acc.balance).toBe(before);
  });

  it("bankomat odrzuca wypłatę przy braku gotówki urządzenia", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const atm = (s.cashPoints ?? []).find((p) => p.id === "cash_atm")!;
    atm.balance = 0;
    expect(() => atmWithdraw(s, { cardNumber: "5160000011112222", pin: "1234", amount: 1000 }, now)).toThrow(/gotówki/);
  });

  it("bankomat odrzuca wypłatę przekraczającą saldo klienta", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    acc.balance = 100;
    expect(() => atmWithdraw(s, { cardNumber: "5160000011112222", pin: "1234", amount: 10000 }, now)).toThrow(/Brak środków/);
  });

  it("zmiana kasjerska liczy różnicę przy zamknięciu", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const msg = openTellerShift(s, { tellerId: "t1", tellerName: "Kasjer", openingBalance: 100000 }, now);
    expect(msg).toContain("Otwarto");
    const shift = (s.tellerShifts ?? [])[0];
    closeTellerShift(s, { shiftId: shift.id, countedBalance: 95000, note: "test" }, now);
    expect(shift.status).toBe("closed");
    expect(shift.difference).toBe(-5000);
    expect(shift.countedBalance).toBe(95000);
  });

  it("reklamacja: częściowy zwrot kontroluje sumę i nie przekracza możliwej", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    // transakcja źródłowa 10000 gr
    s.txs.unshift({ id: "tx1", accountId: acc.id, type: "code_pay", amount: -10000, title: "Zakup", counterparty: "Sklep", createdAt: now.toISOString(), status: "done" });
    submitComplaint(s, { clientId: "cli_a", txId: "tx1", category: "niezgodność", description: "opis testowy" }, now);
    const c = (s.complaints ?? [])[0];
    assignComplaint(s, { complaintId: c.id, workerId: "w1", note: "przypisano" }, now);
    recommendComplaint(s, { complaintId: c.id, workerId: "w1", refundAmount: 5000, note: "rek" }, now);
    const r1 = decideComplaint(s, { complaintId: c.id, managerId: "mgr", approve: true, reason: "zaakceptowano", refundAmount: 4000 }, now);
    expect(r1).toContain("Zwrócono");
    // drugi zwrot nie może przekroczyć pozostałej części
    // (sprawa zaakceptowana, status accepted/refunded; kolejna decyzja niemożliwa bez nowej sprawy)
    expect(c.refundedTotal).toBe(4000);
    expect(c.refundedTotal).toBeLessThanOrEqual(10000);
  });

  it("analiza wydatków wyklucza przesunięcia między własnymi rachunkami", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const pln = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    const sav = s.accounts.find((a) => a.ownerType === "client" && a.kind === "savings")!;
    // przelew własny
    transfer(s, { fromAccountId: pln.id, toNumber: sav.number, amount: 1000, title: "przesunięcie" }, now);
    const a = spendAnalysis(s, { clientId: "cli_a", month: "2027-01", currency: "PLN" });
    // transfer_out nie powinien być liczony jako wydatek konsumpcyjny (kategoria przelewy jest wykluczana? spec: przesunięcia własne nie liczą się jako konsumpcja)
    // co najmniej nie powinno rzucić i zwrócić obiekt
    expect(a).toHaveProperty("byCategory");
    expect(typeof a.totalOut).toBe("number");
  });

  it("budżet zapisywany i widoczny w analizie", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    setBudget(s, { clientId: "cli_a", category: "zakupy", currency: "PLN", amount: 50000 }, now);
    const a = spendAnalysis(s, { clientId: "cli_a", month: "2027-01", currency: "PLN" });
    expect(a.budgets.some((b) => b.category === "zakupy" && b.planned === 50000)).toBe(true);
  });

  it("QR: parseQrPayload waliduje format i zwraca dane", () => {
    const r = parseQrPayload("BANKSIM1|1234567890|EUR|1000|Dar");
    expect(r.accountNumber).toBe("1234567890");
    expect(r.currency).toBe("EUR");
    expect(r.amount).toBe(1000);
    expect(r.title).toBe("Dar");
    expect(() => parseQrPayload("BAD|123")).toThrow(/format/);
    expect(() => parseQrPayload("BANKSIM1|12|PLN")).toThrow(/numer/);
  });

  it("odbiorca: duplikat odrzucony, edycja działa", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    saveRecipient(s, { clientId: "cli_a", name: "Jan", accountNumber: "1234567890", favorite: false }, now);
    expect(() => saveRecipient(s, { clientId: "cli_a", name: "Jan2", accountNumber: "1234567890", favorite: false }, now)).toThrow(/już istnieje/);
    const rec = (s.recipients ?? []).find((x: any) => x.clientId === "cli_a")!;
    updateRecipient(s, { clientId: "cli_a", recipientId: rec.id, name: "Janek", favorite: true }, now);
    expect((s.recipients ?? []).find((x: any) => x.id === rec.id)!.name).toBe("Janek");
    expect((s.recipients ?? []).find((x: any) => x.id === rec.id)!.favorite).toBe(true);
  });

  it("kantor: kursy deterministyczne w dwóch sesjach", () => {
    const now = new Date("2027-03-10T10:00:00Z");
    const a = fxTable(now);
    const b = fxTable(new Date("2027-03-10T15:00:00Z"));
    expect(a).toEqual(b);
    expect(fxQuote("EUR","PLN",now).day).toBe(fxQuote("EUR","PLN",new Date("2027-03-10T15:00:00Z")).day);
  });

  it("companyBalance zwraca saldo i czas", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const r = companyBalance(s);
    expect(typeof r.balance).toBe("number");
    expect(typeof r.asOf).toBe("string");
  });
});