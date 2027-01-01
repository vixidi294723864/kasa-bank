import { pinDigest, verifyPin } from "../credentials";
vi.mock("server-only", () => ({}));
import { describe, expect, it, vi } from "vitest";
import { buildInitialState } from "../initial";
import { ensureBankExtras, openAccount, type BankState } from "../bank";
import {
  verifyBankCard,
  linkLoyaltyCard,
  unlinkLoyaltyCard,
  payByLoyalty,
  refundByLoyalty,
  loyaltyLinkStatus,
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

describe("lojalnosc sklep-bank (kod)", () => {
  it("weryfikacja karty zlym PIN-em odrzuca", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    expect(() => verifyBankCard(s, { cardNumber: "5160000011112222", pin: "0000" })).toThrow();
  });

  it("powiazanie i zdjecie powiazania", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const msg = linkLoyaltyCard(s, { storeId: "store_demo", loyaltyCardNumber: "1234", cardNumber: "5160000011112222", pin: "1234" }, now);
    expect(msg).toContain("powiązana");
    expect(s.loyaltyLinks.length).toBe(1);
    const removed = unlinkLoyaltyCard(s, { loyaltyCardNumber: "1234" }, now);
    expect(removed).toContain("zdjęte");
    expect(s.loyaltyLinks.length).toBe(0);
  });

  it("wiąże kartę z zabezpieczonym PIN-em", () => {
    vi.stubEnv("BANK_CREDENTIAL_SECRET", "synthetic-loyalty-test-credential-secret");
    try {
      const now = new Date("2027-01-01T10:00:00Z");
      const s = seeded(now);
      s.cards[0].pin = pinDigest("1234");
      const input = { storeId: "store_demo", loyaltyCardNumber: "1234", cardNumber: s.cards[0].number, pin: "1234" };
      expect(() => linkLoyaltyCard(s, { ...input, pin: "0000" }, now, verifyPin)).toThrow("Błędny PIN");
      expect(s.loyaltyLinks).toHaveLength(0);
      linkLoyaltyCard(s, input, now, verifyPin);
      expect(s.loyaltyLinks).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("obciazenie konta bez srodkow odrzuca", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    const pln = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!;
    pln.balance = 0;
    linkLoyaltyCard(s, { storeId: "store_demo", loyaltyCardNumber: "1234", cardNumber: "5160000011112222", pin: "1234" }, now);
    expect(() => payByLoyalty(s, { loyaltyCardNumber: "1234", amount: 1000 }, now)).toThrow();
  });

  it("zwrot na powiazane konto", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    linkLoyaltyCard(s, { storeId: "store_demo", loyaltyCardNumber: "1234", cardNumber: "5160000011112222", pin: "1234" }, now);
    const before = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!.balance;
    payByLoyalty(s, { loyaltyCardNumber: "1234", amount: 1000 }, now);
    const afterPay = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!.balance;
    expect(afterPay).toBe(before - 1000);
    const r = refundByLoyalty(s, { loyaltyCardNumber: "1234", amount: 1000 }, now);
    expect(r.message).toContain("Zwrócono");
    const afterRefund = s.accounts.find((a) => a.ownerType === "client" && a.currency === "PLN")!.balance;
    expect(afterRefund).toBe(before);
  });

  it("skan karty bez powiazania odrzuca", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    expect(() => payByLoyalty(s, { loyaltyCardNumber: "9999", amount: 1000 }, now)).toThrow();
    expect(loyaltyLinkStatus(s, { loyaltyCardNumber: "9999" }).linked).toBe(false);
  });

  it("status powiazania po link i unlink", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const s = seeded(now);
    linkLoyaltyCard(s, { storeId: "store_demo", loyaltyCardNumber: "1234", cardNumber: "5160000011112222", pin: "1234" }, now);
    expect(loyaltyLinkStatus(s, { loyaltyCardNumber: "1234" }).linked).toBe(true);
    unlinkLoyaltyCard(s, { loyaltyCardNumber: "1234" }, now);
    expect(loyaltyLinkStatus(s, { loyaltyCardNumber: "1234" }).linked).toBe(false);
  });
});