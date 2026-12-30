import { describe, expect, it } from "vitest";
import {
  defaultAutoPromoSettings,
  generateOneAutoPromo,
  normalizeAutoPromoSettings,
  runAutoPromotions,
  dayKey,
  addDaysKey,
} from "@/lib/automation";
import { computeTotals, type CartLine } from "@/lib/cart";
import { isPromoUsable, promoExhausted, promoExpired, promoStatus } from "@/lib/promotions";
import type { Category, Product, Promotion } from "@/lib/types";

function product(id: number, over: Partial<Product> = {}): Product {
  return {
    id: `p${id}`,
    storeId: "s1",
    name: `Produkt ${id}`,
    price: 200 + (id % 9) * 100, // 2,00 - 10,00 zł
    vat: 23,
    categoryId: id % 2 === 0 ? "c1" : "c2",
    image: "/x.webp",
    byWeight: false,
    unit: "szt",
    barcode: `59000000000${String(id).padStart(2, "0")}`,
    ...over,
  };
}

const CATEGORIES: Category[] = [
  { id: "c1", storeId: "s1", name: "Napoje", emoji: "🥤", color: "#fff", order: 0 },
  { id: "c2", storeId: "s1", name: "Słodycze", emoji: "🍫", color: "#fff", order: 1 },
];

const PRODUCTS: Product[] = [
  ...Array.from({ length: 20 }, (_, i) => product(i + 1)),
  product(90, { byWeight: true, name: "Jabłka na wagę", unit: "kg" }),
];

const NOW = new Date(2026, 11, 30, 10, 0, 0); // 30.12.2026

function line(over: Partial<CartLine> = {}): CartLine {
  return {
    productId: "p1",
    name: "Produkt 1",
    image: "",
    unitPrice: 500,
    qty: 3,
    byWeight: false,
    unit: "szt",
    vat: 23,
    categoryId: "c1",
    ...over,
  };
}

function promo(over: Partial<Promotion>): Promotion {
  return {
    id: "prm_test",
    storeId: "s1",
    name: "Promocja",
    kind: "product",
    active: true,
    productId: "p1",
    minQty: 1,
    discountType: "percent",
    value: 10,
    ...over,
  };
}

describe("automatyczne promocje – generowanie", () => {
  it("domyślnie wyłączony; normalizacja pilnuje zakresów", () => {
    expect(defaultAutoPromoSettings().enabled).toBe(false);
    const s = normalizeAutoPromoSettings({
      enabled: true,
      dailyCount: 999,
      maxPercent: 999,
      maxAmount: -5,
      allowedTypes: ["next_free", "bogus"],
      minQtyMin: 5,
      minQtyMax: 2,
      extraQtyMin: 0,
      extraQtyMax: 200,
      durationDays: 9999,
      maxUses: -1,
    });
    expect(s.dailyCount).toBe(20);
    expect(s.maxPercent).toBe(100);
    expect(s.maxAmount).toBe(0);
    expect(s.allowedTypes).toEqual(["next_free"]);
    expect(s.minQtyMin).toBe(5);
    expect(s.minQtyMax).toBe(5);
    expect(s.extraQtyMin).toBe(1);
    expect(s.extraQtyMax).toBe(99);
    expect(s.durationDays).toBe(365);
    expect(s.maxUses).toBe(0);
  });

  it("tworzy dziennie dailyCount promocji systemowych z limitami właściciela", () => {
    const settings = {
      ...defaultAutoPromoSettings(),
      enabled: true,
      dailyCount: 4,
      maxPercent: 30,
      maxAmount: 300, // maks. 3,00 zł rabatu
      durationDays: 2,
      maxUses: 5,
      allowedTypes: ["next_free", "next_penny", "next_percent", "next_price", "next_amount", "percent", "amount_per_unit", "bundle_price"] as const,
    };
    const out = runAutoPromotions({ now: NOW, settings, products: PRODUCTS, categories: CATEGORIES, promotions: [], storeId: "s1" });
    expect(out.created).toHaveLength(4);
    expect(out.settings.lastRunDay).toBe("2026-12-30");
    const ids = new Set(out.created.map((p) => p.productId));
    expect(ids.size).toBe(4); // bez powtarzania produktów
    for (const p of out.created) {
      const prod = PRODUCTS.find((x) => x.id === p.productId)!;
      expect(p.source).toBe("auto");
      expect(p.active).toBe(true);
      expect(p.autoDay).toBe("2026-12-30");
      expect(p.name.startsWith("Auto: ")).toBe(true);
      expect(p.usageLimit).toBe(5);
      expect(p.usageCount).toBe(0);
      expect(p.expiresAt).toBeTruthy();
      expect(prod.byWeight).toBe(false);
      const maxPct = 30;
      const maxAmt = 300;
      const m = Math.max(1, p.extraQty ?? 1);
      if (p.discountType === "percent" || p.discountType === "next_percent") {
        expect(p.value).toBeLessThanOrEqual(maxPct);
        expect(p.value).toBeGreaterThanOrEqual(1);
        if (p.discountType === "percent") expect(Math.round((prod.price * p.value) / 100)).toBeLessThanOrEqual(maxAmt);
        else expect(Math.round((prod.price * p.value) / 100) * m).toBeLessThanOrEqual(maxAmt);
      }
      if (p.discountType === "amount_per_unit" || p.discountType === "next_amount") {
        expect(p.value).toBeGreaterThanOrEqual(1);
        expect(p.value * (p.discountType === "next_amount" ? m : 1)).toBeLessThanOrEqual(maxAmt);
      }
      if (p.discountType === "next_price") {
        expect(p.value).toBeGreaterThanOrEqual(1);
        expect(p.value).toBeLessThan(prod.price);
        expect((prod.price - p.value) * m).toBeLessThanOrEqual(maxAmt);
      }
      if (p.discountType === "bundle_price") {
        const n = Math.max(2, p.minQty ?? 2);
        expect(p.value).toBeLessThan(n * prod.price);
        expect(n * prod.price - p.value).toBeLessThanOrEqual(maxAmt);
      }
      if (p.discountType === "next_free" || p.discountType === "next_penny") expect(p.value).toBe(0);
      expect(p.minQty ?? 1).toBeGreaterThanOrEqual(1);
      expect(p.minQty ?? 1).toBeLessThanOrEqual(3);
      if (p.discountType.startsWith("next_")) {
        expect(p.extraQty ?? 1).toBeGreaterThanOrEqual(1);
        expect(p.extraQty ?? 1).toBeLessThanOrEqual(2);
      }
    }
  });

  it("nie powtarza produktów z ostatnich dni i uzupełnia zaległe dni", () => {
    const settings = {
      ...defaultAutoPromoSettings(),
      enabled: true,
      dailyCount: 2,
      allowedTypes: ["next_free"] as const,
      lastRunDay: addDaysKey(dayKey(NOW), -3), // 27.12 – zaległe dni: 28, 29, 30
    };
    const first = runAutoPromotions({ now: NOW, settings, products: PRODUCTS, categories: CATEGORIES, promotions: [], storeId: "s1" });
    // 3 dni (28, 29, 30) × 2 promocje = 6
    expect(first.created).toHaveLength(6);
    expect(new Set(first.created.map((p) => p.autoDay))).toEqual(new Set(["2026-12-28", "2026-12-29", "2026-12-30"]));
    expect(new Set(first.created.map((p) => p.productId)).size).toBe(6);

    // Ponowne uruchomienie tego samego dnia nic nie dodaje.
    const again = runAutoPromotions({
      now: NOW,
      settings: first.settings,
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: first.created,
      storeId: "s1",
    });
    expect(again.created).toHaveLength(0);

    // Następny dzień: nowe produkty (nie te z ostatnich 7 dni).
    const nextDay = new Date(2026, 11, 31, 9, 0, 0);
    const second = runAutoPromotions({
      now: nextDay,
      settings: first.settings,
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: first.created,
      storeId: "s1",
    });
    expect(second.created).toHaveLength(2);
    const oldIds = new Set(first.created.map((p) => p.productId));
    for (const p of second.created) expect(oldIds.has(p.productId)).toBe(false);
  });

  it("wyłączony automat nic nie tworzy i nie nadrabia zaległości po włączeniu", () => {
    const off = runAutoPromotions({
      now: NOW,
      settings: { ...defaultAutoPromoSettings(), enabled: false, lastRunDay: "2026-12-01" },
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: [],
      storeId: "s1",
    });
    expect(off.created).toHaveLength(0);
    expect(off.settings.lastRunDay).toBe("2026-12-30");
  });

  it("respektuje wykluczone kategorie i produkty oraz pomija produkty na wagę", () => {
    const settings = {
      ...defaultAutoPromoSettings(),
      enabled: true,
      dailyCount: 3,
      allowedTypes: ["next_free"] as const,
      excludedCategoryIds: ["c2"],
      excludedProductIds: ["p2", "p4", "p6"],
    };
    const out = runAutoPromotions({ now: NOW, settings, products: PRODUCTS, categories: CATEGORIES, promotions: [], storeId: "s1" });
    expect(out.created).toHaveLength(3);
    for (const p of out.created) {
      const prod = PRODUCTS.find((x) => x.id === p.productId)!;
      expect(prod.categoryId).toBe("c1");
      expect(["p2", "p4", "p6"]).not.toContain(prod.id);
      expect(prod.byWeight).toBe(false);
    }
    // Wszystkie produkty wykluczone → brak promocji.
    const none = generateOneAutoPromo({
      now: NOW,
      settings: { ...settings, excludedCategoryIds: ["c1", "c2"] },
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: [],
      storeId: "s1",
    });
    expect(none).toBeNull();
  });

  it("ręczne dodanie promocji systemowej tworzy jedną promocję z ustawień", () => {
    const settings = { ...defaultAutoPromoSettings(), enabled: false, allowedTypes: ["percent"] as const, maxPercent: 15, maxAmount: 0 };
    const p = generateOneAutoPromo({ now: NOW, settings, products: PRODUCTS, categories: CATEGORIES, promotions: [], storeId: "s1" });
    expect(p).not.toBeNull();
    expect(p!.source).toBe("auto");
    expect(p!.discountType).toBe("percent");
    expect(p!.value).toBeLessThanOrEqual(15);
    expect(p!.autoDay).toBe("2026-12-30");
    expect(p!.expiresAt).toBeTruthy(); // domyślnie 3 dni
  });
});

describe("wyganianie promocji: termin i limit użyć", () => {
  it("bez terminu i bez limitu stara promocja działa dalej", () => {
    const old = promo({ productId: "p1", mode: "always", discountType: "percent", value: 10 });
    expect(promoExpired(old)).toBe(false);
    expect(promoExhausted(old)).toBe(false);
    expect(isPromoUsable(old)).toBe(true);
    expect(promoStatus(old)).toBe("active");
    const t = computeTotals([line({ qty: 1, unitPrice: 500 })], [], [old]);
    expect(t.total).toBe(450);
  });

  it("po terminie promocja sama przestaje działać w koszyku i na kafelkach", () => {
    const now = NOW.getTime();
    const expired = promo({
      id: "e1",
      productId: "p1",
      mode: "always",
      discountType: "percent",
      value: 50,
      expiresAt: new Date(now - 60_000).toISOString(),
    });
    const future = promo({
      id: "f1",
      productId: "p1",
      mode: "always",
      discountType: "percent",
      value: 50,
      expiresAt: new Date(now + 60_000).toISOString(),
    });
    expect(promoExpired(expired, now)).toBe(true);
    expect(isPromoUsable(expired, now)).toBe(false);
    expect(promoStatus(expired, now)).toBe("expired");
    expect(computeTotals([line({ qty: 1, unitPrice: 500 })], [], [expired], false, now).total).toBe(500);
    expect(computeTotals([line({ qty: 1, unitPrice: 500 })], [], [future], false, now).total).toBe(250);
    // Po upływie terminu (now + 2 min) również future przestaje działać.
    expect(isPromoUsable(future, now + 120_000)).toBe(false);
  });

  it("po wykorzystaniu limitu użyć promocja sama się wyłącza", () => {
    const now = NOW.getTime();
    const limited = promo({
      id: "l1",
      productId: "p1",
      mode: "always",
      discountType: "percent",
      value: 50,
      usageLimit: 2,
      usageCount: 2,
      active: false, // tak zapisuje kasa po osiągnięciu limitu
    });
    expect(promoExhausted(limited)).toBe(true);
    expect(isPromoUsable(limited, now)).toBe(false);
    expect(promoStatus(limited, now)).toBe("exhausted");
    expect(computeTotals([line({ qty: 1, unitPrice: 500 })], [], [{ ...limited, active: true }], false, now).total).toBe(500);
    // Po podniesieniu limitu promocja znów działa.
    const raised = { ...limited, active: true, usageLimit: 5 };
    expect(isPromoUsable(raised, now)).toBe(true);
    expect(computeTotals([line({ qty: 1, unitPrice: 500 })], [], [raised], false, now).total).toBe(250);
  });
});
