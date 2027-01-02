import { beforeEach, describe, expect, it, vi } from "vitest";
import { cartDigest, type CartSnapshot } from "@/lib/discount-approval";

const hoisted = vi.hoisted(() => ({
  StorageError: class KasaStorageError extends Error {},
}));

type ApprovalRow = {
  storeId: string;
  cashier: string;
  scope: Record<string, unknown>;
  cartDigest: string;
  used: boolean;
  expired: boolean;
};

const db = {
  commits: [] as Record<string, unknown>[],
  consumed: [] as string[],
  results: new Map<string, { digest: string; result: Record<string, unknown> }>(),
  checkouts: new Map<string, { status: string; amount: number; payload: Record<string, unknown>; digest: string }>(),
  receipts: [] as Record<string, unknown>[],
  approvals: new Map<string, ApprovalRow>(),
  cashConflict: false,
  reserveConflict: false,
  failFinish: false,
  cardpayCustomer: false,
};

const work = { store: "store1", staff: "seller1", name: "Kasjer", role: "seller" };
const snapshot = () => ({
  work,
  counter: db.receipts.length,
  percent: 5,
  categories: [{ id: "cat1", store_id: "store1", name: "Kategoria", emoji: "🛒", color: "#fff", sort_order: 1 }],
  products: [
    {
      id: "p1", store_id: "store1", name: "Produkt", price: 500, vat: "23", category_id: "cat1",
      image: "/p.svg", by_weight: false, unit: "szt", barcode: null,
    },
  ],
  discounts: [{ id: "d1", store_id: "store1", name: "Rabat sklepu", type: "percent", value: 5 }],
  promotions: [
    {
      id: "promo1", store_id: "store1", name: "Promocja 10%", kind: "product", active: true,
      product_id: "p1", mode: "always", min_qty: 1, extra_qty: 1, threshold: 0, scope: "all",
      category_id: null, discount_type: "percent", value: 10, source: "manual", expires_at: null,
      usage_limit: null, usage_count: 0, auto_day: null,
    },
  ],
  customer: db.cardpayCustomer ? {
    id: "c1", store_id: "store1", first_name: "Jan", last_name: "Kowalski",
    number: "1234", points: 0, created_at: "2026-01-01T00:00:00.000Z",
  } : null,
  coupons: [],
  receipt: null,
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/kasa-bank-server", () => ({
  kasaBankEndpoint: () => ({ url: new URL("https://bank.invalid/api/kasa/checkout"), key: "test-key" }),
  KasaBankUnavailable: class KasaBankUnavailable extends Error {},
}));
vi.mock("@/lib/kasa-work-server", () => ({
  workFromSnapshot: () => ({ status: async () => ({ maySell: true }) }),
}));
vi.mock("@/lib/kasa-pin-server", () => ({
  useOnePin: true,
  requestAllowed: () => true,
  sessionHash: () => "session",
  KasaStorageError: hoisted.StorageError,
  kasaDb: () => {
    throw new Error("not used");
  },
  rpc: async (name: string, args: Record<string, unknown>) => {
    if (name === "kasa_pin_sale_read") return snapshot();
    if (name === "kasa_pin_sale_result") {
      const row = db.results.get(String(args.p_operation));
      if (!row) return null;
      return row.digest === args.p_digest ? row.result : { status: "conflict" };
    }
    if (name === "kasa_pin_discount_consume") {
      const row = db.approvals.get(String(args.p_approval));
      if (!row || row.used || row.expired) return "denied";
      if (JSON.stringify(row.scope) !== JSON.stringify(args.p_scope)) return "mismatch";
      if (row.cartDigest !== args.p_cart_digest) return "mismatch";
      row.used = true;
      db.consumed.push(String(args.p_approval));
      return "ok";
    }
    if (name === "kasa_pin_sale_commit") {
      if (db.cashConflict) return { status: "conflict" };
      const result = { status: "ok", receipt: (args.p_data as Record<string, unknown>).receipt };
      db.results.set(String(args.p_operation), { digest: String(args.p_digest), result });
      db.commits.push(args);
      db.receipts.push(result.receipt as Record<string, unknown>);
      return result;
    }
    if (name === "kasa_pin_checkout_read") {
      const op = args.p_operation as string | null;
      if (op === null) return null;
      const row = db.checkouts.get(op);
      if (!row) return null;
      return {
        operation: op,
        storeId: "store1",
        status: row.status,
        amount: row.amount,
        receipt: row.status === "paid" ? (row.payload.receipt as Record<string, unknown>) : null,
      };
    }
    if (name === "kasa_pin_checkout_reserve") {
      if (db.reserveConflict) return "conflict";
      const pData = args.p_data as Record<string, unknown>;
      const receipt = pData.receipt as Record<string, unknown>;
      const op = String(args.p_operation);
      const existing = db.checkouts.get(op);
      if (existing) return existing.digest === args.p_digest ? "ok" : "conflict";
      db.checkouts.set(op, {
        status: "pending",
        amount: Number(receipt.total),
        payload: pData,
        digest: String(args.p_digest),
      });
      return "ok";
    }
    if (name === "kasa_pin_checkout_finish") {
      if (db.failFinish) throw new hoisted.StorageError("storage");
      const op = String(args.p_operation);
      const row = db.checkouts.get(op);
      if (!row) return null;
      if (row.status === "pending") {
        row.status = String(args.p_outcome);
        if (row.status === "paid") db.receipts.push(row.payload.receipt as Record<string, unknown>);
      }
      return {
        operation: op,
        storeId: "store1",
        status: row.status,
        amount: row.amount,
        receipt: row.status === "paid" ? (row.payload.receipt as Record<string, unknown>) : null,
      };
    }
    if (name === "kasa_pin_checkout_actor") return true;
    throw new Error("Unexpected RPC: " + name);
  },
}));

process.env.KASA_BANK_STORE_ID = "store1";
const { bankCheckout, sale, SaleConflict } = await import("@/lib/kasa-sale-server");

const op = () =>
  "11111111-1111-4111-8111-" + String(Math.floor(Math.random() * 1e12)).padStart(12, "0");

const baseCart = (applied: CartSnapshot["applied"], promoOff: string[] = []): CartSnapshot => ({
  lines: [{ productId: "p1", qty: 1 }],
  customerId: null,
  applied,
  promoOff,
});
const approvalFor = (id: string, cart: CartSnapshot, scope: Record<string, unknown>) => {
  const digest = cartDigest(cart);
  db.approvals.set(id, {
    storeId: "store1",
    cashier: "seller1",
    scope,
    cartDigest: digest,
    used: false,
    expired: false,
  });
  return { id, scope, cartDigest: digest };
};

beforeEach(() => {
  db.commits = [];
  db.consumed = [];
  db.results.clear();
  db.checkouts.clear();
  db.receipts = [];
  db.approvals.clear();
  db.cashConflict = false;
  db.reserveConflict = false;
  db.failFinish = false;
  db.cardpayCustomer = false;
});
process.env.KASA_PIN_SECRET = "test-secret-1234567890";

describe("sprzedaż w serwerze /api/kasa-sale", () => {
  it("gotówka: zwykły koszyk sprzedaje się bez zgody i zapisuje paragon raz", async () => {
    const operation = op();
    const command = {
      action: "sale", operation, lines: [{ productId: "p1", qty: 1 }], customerId: null,
      applied: [], promoOff: [], couponId: null, pointsCents: 0, expectedTotal: 450, method: "cash", cashGiven: 500,
    };
    const result = await sale("token", command);
    expect(result.receipt!.id).toBe("rcp_" + operation);
    expect(result.receipt!.total).toBe(450);
    expect(result.receipt!.change).toBe(50);
    expect(result.receipt!.payment).toBe("cash");
    expect(db.consumed).toEqual([]);
    expect(db.commits).toHaveLength(1);
    // Powtórzenie tej samej operacji (np. po awarii odpowiedzi) nie zapisuje drugi raz.
    const retry = await sale("token", command);
    expect(retry.receipt!.id).toBe(result.receipt!.id);
    expect(db.commits).toHaveLength(1);
    expect(db.receipts).toHaveLength(1);
  });

  it("rabat niestandardowy: zgoda serwera jest sprawdzana i zużywana jednorazowo", async () => {
    const cart = baseCart([{ key: "cus_abc", name: "Rabat 10%", type: "percent", value: 10 }]);
    const scope = { kind: "custom", type: "percent", value: 10 };
    const approval = approvalFor("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", cart, scope);
    const operation = op();
    const command = {
      action: "sale", operation,       lines: cart.lines, customerId: null, applied: cart.applied,
      promoOff: [], couponId: null, pointsCents: 0, expectedTotal: 405, method: "cash", cashGiven: 500,
      approvals: [approval],
    };
    const result = await sale("token", command);
    expect(result.receipt!.total).toBe(405);
    expect(db.consumed).toEqual([approval.id]);
    expect(db.approvals.get(approval.id)?.used).toBe(true);
    expect(db.commits).toHaveLength(1);
  });

  it("rabat niestandardowy bez zgody lub ze zmienionym koszykiem jest odrzucany", async () => {
    const cart = baseCart([{ key: "cus_abc", name: "Rabat 10%", type: "percent", value: 10 }]);
    const scope = { kind: "custom", type: "percent", value: 10 };
    const approval = approvalFor("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", cart, scope);
    const command = {
      action: "sale", operation: op(), lines: cart.lines, customerId: null, applied: cart.applied,
      promoOff: [], couponId: null, pointsCents: 0, expectedTotal: 405, method: "cash", cashGiven: 500,
    };
    await expect(sale("token", command)).rejects.toBeInstanceOf(SaleConflict);
    expect(db.consumed).toEqual([]);
    // Zmieniona ilość unieważnia zgodę (inny skrót koszyka).
    await expect(
      sale("token", { ...command, operation: op(), lines: [{ productId: "p1", qty: 2 }], expectedTotal: 810, cashGiven: 900, approvals: [approval] }),
    ).rejects.toBeInstanceOf(SaleConflict);
    expect(db.consumed).toEqual([]);
    expect(db.commits).toHaveLength(0);
  });

  it("wyłączenie promocji na paragonie wymaga zgody i daje cenę bez promocji", async () => {
    const cart = baseCart([], ["promo1"]);
    const scope = { kind: "promo_off", promotionIds: ["promo1"] };
    const approval = approvalFor("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", cart, scope);
    const command = {
      action: "sale", operation: op(), lines: cart.lines, customerId: null, applied: [],
      promoOff: ["promo1"], couponId: null, pointsCents: 0, expectedTotal: 500, method: "cash", cashGiven: 500,
      approvals: [approval],
    };
    const result = await sale("token", command);
    expect(result.receipt!.total).toBe(500);
    expect(result.receipt!.discountTotal).toBe(0);
    expect(db.consumed).toEqual([approval.id]);
  });

  it("równoległy zapis w trakcie rezerwacji banku jest odrzucany", async () => {
    db.cashConflict = true;
    const command = {
      action: "sale", operation: op(), lines: [{ productId: "p1", qty: 1 }], customerId: null,
      applied: [], promoOff: [], couponId: null, pointsCents: 0, expectedTotal: 450, method: "cash", cashGiven: 450,
    };
    await expect(sale("token", command)).rejects.toBeInstanceOf(SaleConflict);
    expect(db.receipts).toHaveLength(0);
  });
});

describe("płatność BankSawrk przez rezerwację i idempotentny checkout", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  const reserveCommand = (operation: string, approvals: unknown[] = []) => ({
    action: "checkout-reserve", operation, lines: [{ productId: "p1", qty: 1 }], customerId: null,
    applied: [], promoOff: [], couponId: null, pointsCents: 0, expectedTotal: 450, approvals,
  });
  const chargeCommand = (operation: string) => ({
    action: "checkout-charge", operation, method: "card", cardNumber: "5160000011112222", pin: "1234",
  });
  const bankReply = (status: "paid" | "declined" | "pending") =>
    new Response(JSON.stringify({ ok: true, status, amount: 450 }), { status: 200, headers: { "Content-Type": "application/json" } });

  it("zwykła płatność kartą BankSawrk: rezerwacja, obciążenie i jeden paragon", async () => {
    fetchMock.mockImplementation(async () => bankReply("paid"));
    const operation = op();
    const reserved = await bankCheckout("token", reserveCommand(operation));
    expect(reserved.checkout!.status).toBe("pending");
    expect(reserved.checkout!.amount).toBe(450);
    expect(db.receipts).toHaveLength(0);
    const charged = await bankCheckout("token", chargeCommand(operation));
    expect(charged.checkout?.status).toBe("paid");
    expect(charged.checkout?.receipt?.id).toBe("rcp_" + operation);
    expect(db.receipts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["idempotency-key"]).toBe(operation);
  });

  it("CardPay: powiązanie klienta z rezerwacji, podpisana więź i obciążenie metodą cardpay", async () => {
    db.cardpayCustomer = true;
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.command === "charge") {
        expect(body.method).toBe("cardpay");
        expect(body.loyaltyCardNumber).toBe("1234");
        return bankReply("paid");
      }
      if (body.loyaltyCardNumber === "1234" && !body.command) {
        return new Response(JSON.stringify({ ok: true, linked: true }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: false, error: "brak" }), { status: 400, headers: { "Content-Type": "application/json" } });
    });
    const operation = op();
    const reserve = {
      action: "checkout-reserve", operation, lines: [{ productId: "p1", qty: 1 }], customerId: "c1",
      applied: [], promoOff: [], couponId: null, pointsCents: 0, expectedTotal: 450, approvals: [],
      bankMethod: "cardpay", loyaltyCardNumber: "1234",
    };
    const reserved = await bankCheckout("token", reserve);
    expect(reserved.checkout!.status).toBe("pending");
    expect(reserved.checkout!.binding).toMatch(/^[a-f0-9]{64}$/);
    // Zła więź (zmiana klienta/karty między rezerwacją a obciążeniem) jest odrzucana bez płatności.
    await expect(bankCheckout("token", {
      action: "checkout-charge", operation, method: "cardpay", loyaltyCardNumber: "1234", binding: "0".repeat(64),
    })).rejects.toThrow(/CardPay/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const charged = await bankCheckout("token", {
      action: "checkout-charge", operation, method: "cardpay", loyaltyCardNumber: "1234", binding: reserved.checkout!.binding,
    });
    expect(charged.checkout?.status).toBe("paid");
    expect(db.receipts).toHaveLength(1);
  });

  it("zgoda rabatu jest zużywana przy rezerwacji i nie jest pobierana ponownie przy ponowieniu", async () => {
    const cart = baseCart([{ key: "cus_abc", name: "Rabat 10%", type: "percent", value: 10 }]);
    const scope = { kind: "custom", type: "percent", value: 10 };
    const approval = approvalFor("cccccccc-cccc-4ccc-8ccc-cccccccccccc", cart, scope);
    const operation = op();
    const command = {
      ...reserveCommand(operation, [approval]),
      lines: cart.lines, applied: cart.applied, expectedTotal: 405,
    };
    await bankCheckout("token", command);
    expect(db.consumed).toEqual([approval.id]);
    // Ponowienie rezerwacji tej samej operacji nie zużywa zgody drugi raz.
    await bankCheckout("token", command);
    expect(db.consumed).toEqual([approval.id]);
    expect(db.checkouts.size).toBe(1);
  });

  it("odmowa banku nie tworzy paragonu ani punktów", async () => {
    fetchMock.mockImplementation(async () => bankReply("declined"));
    const operation = op();
    await bankCheckout("token", reserveCommand(operation));
    const result = await bankCheckout("token", chargeCommand(operation));
    expect(result.checkout?.status).toBe("declined");
    expect(result.checkout?.receipt).toBeNull();
    expect(db.receipts).toHaveLength(0);
  });

  it("awaria odpowiedzi banku i ponowienie ze statusem nie obciąża klienta drugi raz", async () => {
    let chargeCalls = 0;
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const command = JSON.parse(String(init.body)).command as string;
      if (command === "status") return bankReply("pending");
      chargeCalls++;
      if (chargeCalls === 1) throw new Error("timeout");
      return bankReply("paid");
    });
    const operation = op();
    await bankCheckout("token", reserveCommand(operation));
    const first = await bankCheckout("token", chargeCommand(operation));
    expect(first.checkout?.status).toBe("pending");
    expect(db.receipts).toHaveLength(0);
    const status = await bankCheckout("token", { action: "checkout-status", operation });
    expect(status.checkout?.status).toBe("pending");
    const retry = await bankCheckout("token", chargeCommand(operation));
    expect(retry.checkout?.status).toBe("paid");
    expect(db.receipts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const call of fetchMock.mock.calls) {
      expect(((call[1] as RequestInit).headers as Record<string, string>)["idempotency-key"]).toBe(operation);
    }
  });

  it("bank pobrał, zapis paragonu się nie udał, ponowienie dopisuje paragon tylko raz", async () => {
    fetchMock.mockImplementation(async () => bankReply("paid"));
    const operation = op();
    await bankCheckout("token", reserveCommand(operation));
    db.failFinish = true;
    const failed = await bankCheckout("token", chargeCommand(operation));
    expect(failed.checkout?.status).toBe("pending");
    expect(db.receipts).toHaveLength(0);
    db.failFinish = false;
    const retry = await bankCheckout("token", chargeCommand(operation));
    expect(retry.checkout?.status).toBe("paid");
    expect(db.receipts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls) {
      expect(((call[1] as RequestInit).headers as Record<string, string>)["idempotency-key"]).toBe(operation);
    }
  });

  it("równoległa rezerwacja jest odrzucana, gdy sklep ma oczekującą płatność", async () => {
    db.reserveConflict = true;
    await expect(bankCheckout("token", reserveCommand(op()))).rejects.toBeInstanceOf(SaleConflict);
    expect(db.checkouts.size).toBe(0);
  });
});
