import { describe, expect, it } from "vitest";
import { runCoupons } from "@/lib/automation";
import { computeReceiptRefund, computeTotals, toReceiptItems, type CartLine } from "@/lib/cart";
import {
  activeCouponsFor,
  couponDescription,
  couponEffectiveStatus,
  couponIsActive,
  couponName,
  couponToPromotion,
  COUPON_TYPES,
} from "@/lib/coupons";
import type { Category, Coupon, CouponSettings, Customer, Product, Promotion } from "@/lib/types";

function product(id: string, over: Partial<Product> = {}): Product {
  return {
    id,
    storeId: "s1",
    name: `Produkt ${id}`,
    price: 500,
    vat: 23,
    categoryId: "c1",
    image: "/x.webp",
    byWeight: false,
    unit: "szt",
    barcode: null,
    ...over,
  };
}

const PRODUCTS: Product[] = [
  product("p1", { name: "Czekolada", price: 500 }),
  product("p2", { name: "Sok", price: 300 }),
  product("p3", { name: "Kawa", price: 1200 }),
  product("p4", { name: "Jabłka", price: 400, byWeight: true, unit: "kg" }),
];

const CATEGORIES: Category[] = [{ id: "c1", storeId: "s1", name: "Sklep", emoji: "🛒", color: "#fff", order: 0 }];

const CUSTOMERS: Customer[] = [
  { id: "cus1", storeId: "s1", firstName: "Jan", lastName: "Kowalski", number: "12345678", points: 0, createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "cus2", storeId: "s1", firstName: "Maria", lastName: "Nowak", number: "23456781", points: 0, createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "cus3", storeId: "s1", firstName: "Piotr", lastName: "Wiśniewski", number: "34567812", points: 0, createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "cus_no_card", storeId: "s1", firstName: "Bez", lastName: "Karty", number: "", points: 0, createdAt: "2026-01-01T00:00:00.000Z" },
];

const NOW = new Date(2026, 11, 30, 12, 0, 0);

function coupon(over: Partial<Coupon>): Coupon {
  return {
    id: "kpn1",
    storeId: "s1",
    customerId: "cus1",
    name: "Kupon",
    type: "percent",
    value: 10,
    productId: null,
    status: "active",
    createdAt: NOW.toISOString(),
    expiresAt: new Date(NOW.getTime() + 2 * 86_400_000).toISOString(),
    usedAt: null,
    source: "manual",
    ...over,
  };
}

function line(over: Partial<CartLine> = {}): CartLine {
  return {
    productId: "p1",
    name: "Czekolada",
    image: "",
    unitPrice: 500,
    qty: 1,
    byWeight: false,
    unit: "szt",
    vat: 23,
    categoryId: "c1",
    ...over,
  };
}

function settings(over: Partial<CouponSettings> = {}): CouponSettings {
  return {
    enabled: true,
    dailyCount: 3,
    allowedTypes: [...COUPON_TYPES],
    maxPercent: 30,
    maxAmount: 1000,
    validityDays: 2,
    lastRunDay: null,
    ...over,
  };
}

describe("przydział kuponów (automat)", () => {
  it("wyłączony automat nic nie przydziela", () => {
    const out = runCoupons({ now: NOW, settings: settings({ enabled: false }), products: PRODUCTS, customers: CUSTOMERS, coupons: [], storeId: "s1" });
    expect(out.created).toHaveLength(0);
    expect(out.settings.lastRunDay).toBe("2026-12-30");
  });

  it("przydziela dailyCount kuponów dziennie losowym klientom z kartą", () => {
    const out = runCoupons({
      now: NOW,
      settings: settings({ dailyCount: 3, allowedTypes: ["percent"], maxPercent: 20, maxAmount: 0 }),
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: [],
      storeId: "s1",
    });
    expect(out.created).toHaveLength(3);
    const customersUsed = new Set(out.created.map((c) => c.customerId));
    expect(customersUsed.size).toBe(3); // każdy klient dostaje najwyżej jeden kupon dziennie
    expect(customersUsed.has("cus_no_card")).toBe(false); // tylko klienci z kartą
    for (const c of out.created) {
      expect(c.source).toBe("auto");
      expect(c.status).toBe("active");
      expect(c.autoDay).toBe("2026-12-30");
      expect(c.usedAt).toBeNull();
      expect(c.type).toBe("percent");
      expect(c.value).toBeGreaterThanOrEqual(1);
      expect(c.value).toBeLessThanOrEqual(20);
      expect(c.name.startsWith("Kupon: ")).toBe(true);
      // ważność 2 dni od wydania
      expect(Date.parse(c.expiresAt!) - Date.parse(c.createdAt)).toBe(2 * 86_400_000);
      expect(couponIsActive(c, NOW.getTime())).toBe(true);
    }
  });

  it("kupony produktowe mają wskazany (wylosowany) produkt, a bez terminu nie wygasają", () => {
    const out = runCoupons({
      now: NOW,
      settings: settings({ dailyCount: 2, allowedTypes: ["free_product"], validityDays: null }),
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: [],
      storeId: "s1",
    });
    expect(out.created).toHaveLength(2);
    for (const c of out.created) {
      expect(c.type).toBe("free_product");
      expect(c.productId).toBeTruthy();
      expect(PRODUCTS.find((p) => p.id === c.productId)?.byWeight).toBe(false);
      expect(c.expiresAt).toBeNull();
      expect(couponIsActive(c, NOW.getTime() + 365 * 86_400_000)).toBe(true);
    }
  });

  it("uzupełnia zaległe dni i nie dubluje przydziału tego samego dnia", () => {
    const first = runCoupons({
      now: NOW,
      settings: settings({ dailyCount: 1, lastRunDay: "2026-12-27", allowedTypes: ["amount"], maxAmount: 500 }),
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: [],
      storeId: "s1",
    });
    expect(first.created).toHaveLength(3); // 28, 29, 30 grudnia
    expect(new Set(first.created.map((c) => c.autoDay))).toEqual(new Set(["2026-12-28", "2026-12-29", "2026-12-30"]));
    for (const c of first.created) {
      expect(c.type).toBe("amount");
      expect(c.value).toBeGreaterThan(0);
      expect(c.value).toBeLessThanOrEqual(500);
    }

    const again = runCoupons({
      now: NOW,
      settings: first.settings,
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: first.created,
      storeId: "s1",
    });
    expect(again.created).toHaveLength(0);
  });
});

describe("status i użycie kuponu", () => {
  it("kupon wygasa po terminie i znika z aktywnych", () => {
    const c = coupon({ expiresAt: new Date(NOW.getTime() + 60_000).toISOString() });
    expect(couponEffectiveStatus(c, NOW.getTime())).toBe("active");
    expect(couponEffectiveStatus(c, NOW.getTime() + 120_000)).toBe("expired");
    expect(couponIsActive(c, NOW.getTime() + 120_000)).toBe(false);
    expect(activeCouponsFor([c], "cus1", NOW.getTime())).toHaveLength(1);
    expect(activeCouponsFor([c], "cus1", NOW.getTime() + 120_000)).toHaveLength(0);
    // kupon bez terminu działa długo
    expect(couponIsActive(coupon({ expiresAt: null }), NOW.getTime() + 999 * 86_400_000)).toBe(true);
  });

  it("kupon użyty albo anulowany nie jest aktywny (nie da się użyć drugi raz)", () => {
    const used = coupon({ status: "used", usedAt: NOW.toISOString() });
    const cancelled = coupon({ status: "cancelled" });
    expect(couponEffectiveStatus(used)).toBe("used");
    expect(couponEffectiveStatus(cancelled)).toBe("cancelled");
    expect(couponIsActive(used)).toBe(false);
    expect(couponIsActive(cancelled)).toBe(false);
    expect(activeCouponsFor([used, cancelled, coupon({ id: "kpn2" })], "cus1", NOW.getTime()).map((c) => c.id)).toEqual(["kpn2"]);
  });
});

describe("kupon działa w kasie jak promocja/rabat", () => {
  it("produkt za darmo, za 1 grosz i za 1 zł", () => {
    const free = couponToPromotion(coupon({ type: "free_product", productId: "p1", value: 0 }), PRODUCTS);
    expect(computeTotals([line({ productId: "p1", unitPrice: 500, qty: 1 })], [], [free]).total).toBe(0);
    // druga sztuka już w normalnej cenie
    expect(computeTotals([line({ productId: "p1", unitPrice: 500, qty: 2 })], [], [free]).total).toBe(500);

    const penny = couponToPromotion(coupon({ type: "penny_product", productId: "p1", value: 0 }), PRODUCTS);
    expect(computeTotals([line({ productId: "p1", unitPrice: 500, qty: 1 })], [], [penny]).total).toBe(1);
    expect(computeTotals([line({ productId: "p1", unitPrice: 500, qty: 2 })], [], [penny]).total).toBe(501);

    const zloty = couponToPromotion(coupon({ type: "zloty_product", productId: "p1", value: 0 }), PRODUCTS);
    expect(computeTotals([line({ productId: "p1", unitPrice: 500, qty: 1 })], [], [zloty]).total).toBe(100);
  });

  it("procent, kwota, stała cena i kup N + M", () => {
    const two = [line({ productId: "p1", qty: 1, unitPrice: 1000 }), line({ productId: "p2", qty: 1, unitPrice: 500 })];
    const cartPct = couponToPromotion(coupon({ type: "percent", value: 10, productId: null }), PRODUCTS);
    expect(computeTotals(two, [], [cartPct]).total).toBe(1350);

    const prodPct = couponToPromotion(coupon({ type: "percent", value: 50, productId: "p1" }), PRODUCTS);
    const t = computeTotals(two, [], [prodPct]);
    expect(t.total).toBe(1000); // 1000 - 500 + 500
    expect(t.lines[1].paidTotal).toBe(500);

    const amount = couponToPromotion(coupon({ type: "amount", value: 300, productId: null }), PRODUCTS);
    expect(computeTotals(two, [], [amount]).total).toBe(1200);

    const bundle = couponToPromotion(coupon({ type: "bundle_price", value: 500, productId: "p1", minQty: 2 }), PRODUCTS);
    // 2 × Czekolada po 5 zł, zestaw za 5 zł
    expect(computeTotals([line({ productId: "p1", unitPrice: 500, qty: 2 })], [], [bundle]).total).toBe(500);

    const nextFree = couponToPromotion(coupon({ type: "next_free", value: 0, productId: "p2", minQty: 2, extraQty: 1 }), PRODUCTS);
    // Sok 3 zł: kup 2, kolejna gratis → 2 × 3 zł
    expect(computeTotals([line({ productId: "p2", unitPrice: 300, qty: 3 })], [], [nextFree]).total).toBe(600);
  });

  it("rabaty z kuponu łączą się z promocjami i kartą, nigdy nie przekraczają wartości pozycji", () => {
    // kupon -60% na produkt + promocja z kartą -60% → suma procentów maks. 100%
    const card: Promotion = { id: "l1", storeId: "s1", name: "Karta -60%", kind: "loyalty", active: true, scope: "all", discountType: "percent", value: 60 };
    const c = couponToPromotion(coupon({ type: "percent", value: 60, productId: "p1" }), PRODUCTS);
    const t = computeTotals([line({ productId: "p1", unitPrice: 500, qty: 1 })], [], [card, c], true);
    // najpierw promocja artykułowa (kupon -60%: 300 gr), potem karta -60% od pozostałych 200 gr (120 gr) → 80 gr
    expect(t.total).toBe(80);
    expect(t.discountTotal).toBe(420);
    expect(t.lines[0].paidTotal).toBe(80);
    // kupon na cały koszyk -100% + karta nie zrobią ceny ujemnej
    const full = couponToPromotion(coupon({ type: "percent", value: 100, productId: null }), PRODUCTS);
    const tFull = computeTotals([line({ productId: "p1", unitPrice: 500, qty: 1 })], [], [card, full], true);
    expect(tFull.total).toBe(0);
    expect(tFull.lines[0].paidTotal).toBe(0);

    // ogromna kwota kuponu nie zrobi ceny ujemnej
    const big = couponToPromotion(coupon({ type: "amount", value: 99999, productId: null }), PRODUCTS);
    const t2 = computeTotals([line({ qty: 2, unitPrice: 300 })], [{ key: "m", name: "Rabat", type: "percent", value: 10 }], [big]);
    expect(t2.total).toBe(0);
    expect(t2.lines[0].paidTotal).toBe(0);

    // kupon 2+1 gratis + promocja artykułowa (wygrywa większa) – bez podwójnego rabatu na pozycji
    const deal: Promotion = {
      id: "n1",
      storeId: "s1",
      name: "2+1 gratis",
      kind: "product",
      active: true,
      productId: "p2",
      mode: "quantity",
      minQty: 2,
      extraQty: 1,
      discountType: "next_free",
      value: 0,
    };
    const couponDeal = couponToPromotion(coupon({ type: "free_product", productId: "p2", value: 0 }), PRODUCTS);
    const t3 = computeTotals([line({ productId: "p2", unitPrice: 300, qty: 3 })], [], [deal, couponDeal]);
    // 2+1 gratis daje 300 gr; kupon za darmo daje 300 gr na 1 szt. – wygrywa jedna, wynik 900 - 300 = 600
    expect(t3.total).toBe(600);
    expect(t3.promotionDiscount).toBeLessThanOrEqual(900);
  });

  it("zwroty po kuponie liczą się od kwoty zapłaconej i nie przekraczają zapłaty", () => {
    const free = couponToPromotion(coupon({ id: "kpn_free", type: "free_product", productId: "p1", value: 0 }), PRODUCTS);
    const t = computeTotals([line({ productId: "p1", unitPrice: 500, qty: 2 }), line({ productId: "p2", unitPrice: 300, qty: 1 })], [], [free]);
    expect(t.total).toBe(800); // 2 × 5 zł - 5 zł + 3 zł
    const receipt = {
      id: "r1",
      storeId: "s1",
      number: "0001/12/2026",
      createdAt: NOW.toISOString(),
      staffId: "x",
      staffName: "Kasia",
      customerId: "cus1",
      customerName: "Jan Kowalski",
      customerNumber: "12345678",
      items: toReceiptItems(t),
      subtotal: t.subtotal,
      discountTotal: t.discountTotal,
      discountLabel: "",
      pointsUsed: 0,
      total: t.total,
      payment: "cash" as const,
      cashGiven: 0,
      change: 0,
      pointsEarned: 0,
      refundedTotal: 0,
    };
    expect(computeReceiptRefund(receipt, { 0: 2, 1: 1 }).total).toBe(800);
    expect(computeReceiptRefund(receipt, { 0: 1 }).total).toBe(250); // połowa z 5 zł opłaconych za 2 szt.
    expect(computeReceiptRefund(receipt, { 1: 1 }).total).toBe(300);
  });

  it("nazwy i opisy kuponów po polsku", () => {
    const p1 = PRODUCTS[0];
    expect(couponDescription(coupon({ type: "percent", value: 15, productId: null }), PRODUCTS)).toBe("−15% na cały koszyk");
    expect(couponDescription(coupon({ type: "free_product", productId: "p1", value: 0 }), PRODUCTS)).toBe("Czekolada za darmo");
    expect(couponDescription(coupon({ type: "penny_product", productId: "p1", value: 0 }), PRODUCTS)).toBe("Czekolada za 1 grosz");
    expect(couponDescription(coupon({ type: "next_free", productId: "p2", minQty: 2, extraQty: 2, value: 0 }), PRODUCTS)).toBe("Sok: kup 2, kolejne 2 gratis");
    expect(couponName("free_product", 0, p1)).toBe("Kupon: Czekolada za darmo");
    expect(couponName("zloty_product", 0, p1)).toBe("Kupon: Czekolada za 1 zł");
  });
});
