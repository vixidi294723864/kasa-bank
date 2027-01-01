import { describe, expect, it } from "vitest";
import { buildInitialState } from "../initial";
import {
  ensureBankExtras,
  openAccount,
  accountStatement,
  spendAnalysis,
  saveRecipient,
  deleteRecipient,
  toggleRecipientFavorite,
  qrPayload,
  setCardControls,
  bankDashboard,
  companyBalance,
  notify,
  markNotificationRead,
  markAllNotificationsRead,
  type BankState,
} from "../bank";

function seeded(now: Date): BankState {
  const s = buildInitialState(now);
  s.clients.push({ id: "cli_a", name: "Anna Test", email: "anna@test.pl", password: "x", pin: "enc", phone: "" });
  ensureBankExtras(s, now);
  const pln = openAccount(s, { clientId: "cli_a", kind: "personal" }, now).account;
  pln.balance = 100000;
  s.accounts.push({ id: "acc_store", ownerId: "store_demo", ownerType: "store", kind: "business", name: "Sklep", number: "12102000010000000000000505", balance: 0, status: "active", createdAt: now.toISOString(), parentId: null, dailyLimit: null, currency: "PLN" });
  s.cards.push({ id: "card_a", accountId: pln.id, clientId: "cli_a", number: "5160000011112222", barcode: "5901000000014", pin: "1234", limitSingle: 100000, limitDaily: 300000, active: true, virtual: true, createdAt: now.toISOString(), spentToday: 0, spentDay: "" });
  return s;
}

describe("nowe funkcje (kod)", () => {
  it("wyciąg liczy saldo otwarcia i zamknięcia", () => {
    const now = new Date("2027-01-02T10:00:00Z");
    const s = seeded(new Date("2027-01-01T10:00:00Z"));
    const acc = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    acc.balance = 50000;
    const stmt = accountStatement(s, { accountId: acc.id, from: "2027-01-01", to: "2027-01-02" });
    expect(stmt.currency).toBe("PLN");
    expect(typeof stmt.opening).toBe("number");
    expect(typeof stmt.closing).toBe("number");
  });

  it("analiza wydatków zwraca kategorie", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const a = spendAnalysis(s, { clientId: "cli_a", month: "2027-01", currency: "PLN" });
    expect(a).toHaveProperty("byCategory");
    expect(a).toHaveProperty("totalOut");
  });

  it("powiadomienia: deduplikacja i oznaczanie", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    notify(s, "cli_a", "k1", { kind: "info", title: "T", body: "B" });
    notify(s, "cli_a", "k1", { kind: "info", title: "T", body: "B" });
    expect((s.notifications ?? []).filter((n) => n.clientId === "cli_a").length).toBe(1);
    markNotificationRead(s, { clientId: "cli_a", id: (s.notifications![0].id) });
    expect(s.notifications![0].read).toBe(true);
    notify(s, "cli_a", "k2", { kind: "info", title: "T2", body: "B2" });
    markAllNotificationsRead(s, { clientId: "cli_a" });
    expect((s.notifications ?? []).every((n) => n.read)).toBe(true);
  });

  it("odbiorcy: zapis, ulubiony, usunięcie i QR", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const r = saveRecipient(s, { clientId: "cli_a", name: "Jan", accountNumber: "1234567890", templateAmount: 1000, templateTitle: "Dar", favorite: false }, now);
    const rec = (s.recipients ?? []).find((x) => x.clientId === "cli_a")!;
    expect(rec.name).toBe("Jan");
    toggleRecipientFavorite(s, { clientId: "cli_a", recipientId: rec.id });
    expect((s.recipients ?? []).find((x) => x.id === rec.id)!.favorite).toBe(true);
    expect(qrPayload(rec)).toContain("BANKSIM1");
    deleteRecipient(s, { clientId: "cli_a", recipientId: rec.id });
    expect((s.recipients ?? []).filter((x) => x.id === rec.id).length).toBe(0);
  });

  it("limity karty i dashboard", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    setCardControls(s, { cardId: "card_a", frozen: true, onlineEnabled: false, atmEnabled: true, atmLimitSingle: 50000, atmLimitDaily: 100000 });
    const c = s.cards.find((x) => x.id === "card_a")!;
    expect(c.frozen).toBe(true);
    expect(c.onlineEnabled).toBe(false);
    const d = bankDashboard(s, now);
    expect(typeof d.clients).toBe("number");
    const cb = companyBalance(s);
    expect(typeof cb.balance).toBe("number");
  });
});
