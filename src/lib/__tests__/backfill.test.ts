import { describe, expect, it } from "vitest";
import {
  backfillDays,
  dayKey,
  effectiveBackfillCouponSettings,
  effectiveBackfillPromoSettings,
  runAutoPromotions,
  runBackfillAutomation,
  runCoupons,
} from "@/lib/automation";
import type { Category, Coupon, Customer, Product, Promotion } from "@/lib/types";

function product(i: number): Product {
  return {
    id: `p${i}`,
    storeId: "store_demo",
    name: `Produkt ${i}`,
    price: 200 + (i % 9) * 150,
    vat: 23,
    categoryId: i % 2 === 0 ? "c1" : "c2",
    image: "/x.webp",
    byWeight: false,
    unit: "szt",
    barcode: `59000000000${String(i).padStart(2, "0")}`,
  };
}

const PRODUCTS: Product[] = [
  ...Array.from({ length: 40 }, (_, i) => product(i + 1)),
  product(90),
];
PRODUCTS[PRODUCTS.length - 1] = { ...PRODUCTS[PRODUCTS.length - 1], byWeight: true, unit: "kg", name: "Jabłka na wagę" };

const CATEGORIES: Category[] = [
  { id: "c1", storeId: "store_demo", name: "Napoje", emoji: "🥤", color: "#fff", order: 0 },
  { id: "c2", storeId: "store_demo", name: "Słodycze", emoji: "🍫", color: "#fff", order: 1 },
];

const CUSTOMERS: Customer[] = [
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `cus${i + 1}`,
    storeId: "store_demo",
    firstName: "Klient",
    lastName: `Z Kartą ${i + 1}`,
    number: `1234567${i + 1}`,
    points: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
  })),
  // klient bez numeru karty – musi być pomijany przy kuponach
  {
    id: "cus_bez_karty",
    storeId: "store_demo",
    firstName: "Bez",
    lastName: "Karty",
    number: "",
    points: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const STORE = "store_demo";
const NOW = new Date(2026, 11, 30, 20, 0, 0); // 30.12.2026, 20:00 (czas lokalny)
const emptyInput = (fromDay: string, now = NOW) => ({
  now,
  fromDay,
  storeId: STORE,
  promoSettings: null as unknown,
  couponSettings: null as unknown,
  products: PRODUCTS,
  categories: CATEGORIES,
  promotions: [] as Promotion[],
  customers: CUSTOMERS,
  coupons: [] as Coupon[],
});

describe("backfill zaległych auto promocji i kuponów", () => {
  it("dni od 30.12 do dziś włącznie (i tylko do dziś)", () => {
    expect(backfillDays("2026-12-30", "2026-12-30")).toEqual(["2026-12-30"]);
    expect(backfillDays("2026-12-28", "2026-12-30")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30"]);
    expect(backfillDays("2026-12-31", "2026-12-30")).toEqual([]);
    expect(backfillDays("2026-12-01", "2026-12-30")).toHaveLength(14); // maks. 14 dni wstecz
    expect(backfillDays("2026-12-01", "2026-12-30").at(-1)).toBe("2026-12-30");
  });

  it("wyłączony automat: używa domyślnych włączonych (3 promocje/dzień, 5 kuponów/dzień, max 30%, ważność 2 dni)", () => {
    const res = runBackfillAutomation(emptyInput("2026-12-28"));
    expect(res.promosBackfilled).toBe(true);
    expect(res.couponsBackfilled).toBe(true);

    // promocje: 3 dni × 3 promocje
    expect(res.promosCreated).toHaveLength(9);
    const promoByDay = new Map<string, number>();
    for (const p of res.promosCreated) {
      expect(p.source).toBe("auto");
      expect(p.storeId).toBe(STORE);
      expect(p.active).toBe(true);
      expect(p.autoDay).toBeTruthy();
      promoByDay.set(p.autoDay!, (promoByDay.get(p.autoDay!) ?? 0) + 1);
    }
    expect([...promoByDay.entries()].sort()).toEqual([
      ["2026-12-28", 3],
      ["2026-12-29", 3],
      ["2026-12-30", 3],
    ]);
    expect(new Set(res.promosCreated.map((p) => p.id)).size).toBe(9);
    expect(res.promoSettings.enabled).toBe(true);
    expect(res.promoSettings.dailyCount).toBe(3);
    expect(res.promoSettings.maxPercent).toBe(30);
    expect(res.promoSettings.lastRunDay).toBe("2026-12-30");

    // kupony: 3 dni × 5 kuponów, tylko klienci z numerem karty, każdy klient najwyżej raz dziennie
    expect(res.couponsCreated).toHaveLength(15);
    const couponByDay = new Map<string, Coupon[]>();
    for (const c of res.couponsCreated) {
      expect(c.source).toBe("auto");
      expect(c.status).toBe("active");
      expect(c.customerId).not.toBe("cus_bez_karty");
      expect(CUSTOMERS.find((x) => x.id === c.customerId)!.number.length).toBeGreaterThan(0);
      expect(c.autoDay).toBeTruthy();
      couponByDay.set(c.autoDay!, [...(couponByDay.get(c.autoDay!) ?? []), c]);
    }
    expect([...couponByDay.keys()].sort()).toEqual(["2026-12-28", "2026-12-29", "2026-12-30"]);
    for (const [, list] of couponByDay) {
      expect(list).toHaveLength(5);
      expect(new Set(list.map((c) => c.customerId)).size).toBe(5);
    }
    expect(new Set(res.couponsCreated.map((c) => c.id)).size).toBe(15);
    expect(res.couponSettings.enabled).toBe(true);
    expect(res.couponSettings.dailyCount).toBe(5);
    expect(res.couponSettings.maxPercent).toBe(30);
    expect(res.couponSettings.validityDays).toBe(2);
    expect(res.couponSettings.lastRunDay).toBe("2026-12-30");
    expect(res.couponsCreated.every((c) => c.expiresAt !== null)).toBe(true);
  });

  it("włączone ustawienia właściciela mają pierwszeństwo (np. 6 promocji i 6 kuponów dziennie, max 50%)", () => {
    const input = {
      ...emptyInput("2026-12-30"),
      promoSettings: { enabled: true, dailyCount: 6, maxPercent: 50, durationDays: 3, lastRunDay: "2026-12-30" },
      couponSettings: { enabled: true, dailyCount: 6, maxPercent: 30, maxAmount: 1000, validityDays: 2, lastRunDay: "2026-12-30" },
    };
    const res = runBackfillAutomation(input);
    expect(res.promosCreated).toHaveLength(6);
    expect(res.promosCreated.every((p) => p.autoDay === "2026-12-30")).toBe(true);
    // klientów z kartą jest 6 (bez „cus_bez_karty”)
    expect(res.couponsCreated).toHaveLength(6);
    expect(new Set(res.couponsCreated.map((c) => c.customerId)).size).toBe(6);
    expect(res.couponsCreated.some((c) => c.customerId === "cus_bez_karty")).toBe(false);
    expect(res.promoSettings.dailyCount).toBe(6);
    expect(res.promoSettings.enabled).toBe(true);
    expect(res.couponSettings.enabled).toBe(true);
    expect(res.promoSettings.lastRunDay).toBe("2026-12-30");

    // włączony, ale z porcją 0 → domyślne włączone
    expect(effectiveBackfillPromoSettings({ enabled: true, dailyCount: 0 })).toMatchObject({ enabled: true, dailyCount: 3, maxPercent: 30 });
    expect(effectiveBackfillCouponSettings({ enabled: false, dailyCount: 6 })).toMatchObject({ enabled: true, dailyCount: 5, maxPercent: 30, validityDays: 2, maxAmount: 1000 });
  });

  it("kolejne uruchomienie nie tworzy duplikatów (jeden dzień = jedna porcja)", () => {
    const first = runBackfillAutomation(emptyInput("2026-12-28"));
    expect(first.promosCreated).toHaveLength(9);
    expect(first.couponsCreated).toHaveLength(15);

    const second = runBackfillAutomation({
      ...emptyInput("2026-12-28"),
      promoSettings: first.promoSettings,
      couponSettings: first.couponSettings,
      promotions: first.promosCreated,
      coupons: first.couponsCreated,
    });
    expect(second.promosBackfilled).toBe(false);
    expect(second.couponsBackfilled).toBe(false);
    expect(second.promosCreated).toHaveLength(0);
    expect(second.couponsCreated).toHaveLength(0);
    expect(second.promoSettings).toEqual(first.promoSettings);
    expect(second.couponSettings).toEqual(first.couponSettings);

    // backfill jest jednorazowy: gdy porcja z dnia początkowego istnieje, kolejne przebiegi nic nie robią,
    // a przyszłe dni (31.12, 1.01, 2.01) uzupełnia zwykły automat od lastRunDay = 30.12
    const laterNow = new Date(2027, 0, 2, 8, 0, 0); // 2.01.2027
    const laterBackfill = runBackfillAutomation({
      ...emptyInput("2026-12-28", laterNow),
      promoSettings: first.promoSettings,
      couponSettings: first.couponSettings,
      promotions: first.promosCreated,
      coupons: first.couponsCreated,
    });
    expect(laterBackfill.promosCreated).toHaveLength(0);
    expect(laterBackfill.couponsCreated).toHaveLength(0);
    const laterPromos = runAutoPromotions({
      now: laterNow,
      settings: first.promoSettings,
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: first.promosCreated,
      storeId: STORE,
    });
    expect([...new Set(laterPromos.created.map((p) => p.autoDay))].sort()).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(laterPromos.created).toHaveLength(9);
    expect(laterPromos.settings.lastRunDay).toBe("2027-01-02");
    const laterCoupons = runCoupons({
      now: laterNow,
      settings: first.couponSettings,
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: first.couponsCreated,
      storeId: STORE,
    });
    expect([...new Set(laterCoupons.created.map((c) => c.autoDay))].sort()).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(laterCoupons.created).toHaveLength(15);
    expect(laterCoupons.created.filter((c) => c.customerId === "cus_bez_karty")).toHaveLength(0);
  });

  it("dzień, za który istnieje już część auto promocji/kuponów, nie jest dublowany", () => {
    const existingPromo = {
      id: "prm_auto_existing",
      storeId: STORE,
      name: "Istniejąca auto promocja",
      kind: "product",
      active: true,
      productId: "p1",
      source: "auto",
      autoDay: "2026-12-29",
    } as unknown as Promotion;
    const existingCoupon = {
      id: "kpn_auto_existing",
      storeId: STORE,
      customerId: "cus1",
      name: "Istniejący auto kupon",
      type: "amount",
      value: 200,
      productId: null,
      status: "active",
      createdAt: "2026-12-29T12:00:00.000Z",
      expiresAt: null,
      usedAt: null,
      source: "auto",
      autoDay: "2026-12-29",
    } as unknown as Coupon;

    const res = runBackfillAutomation({
      ...emptyInput("2026-12-28"),
      promotions: [existingPromo],
      coupons: [existingCoupon],
    });
    expect(res.promosCreated.filter((p) => p.autoDay === "2026-12-29")).toHaveLength(0);
    expect(res.promosCreated.map((p) => p.autoDay).sort()).toEqual(["2026-12-28", "2026-12-28", "2026-12-28", "2026-12-30", "2026-12-30", "2026-12-30"]);
    expect(res.couponsCreated.filter((c) => c.autoDay === "2026-12-29")).toHaveLength(0);
    expect(res.couponsCreated).toHaveLength(10);
  });

  it("po backfillu przyszłe dni działają normalnym automatem (bez duplikatów)", () => {
    const res = runBackfillAutomation(emptyInput("2026-12-30"));
    expect(res.promosCreated).toHaveLength(3);
    expect(res.couponsCreated).toHaveLength(5);
    expect(res.promoSettings.enabled).toBe(true);
    expect(res.promoSettings.lastRunDay).toBe("2026-12-30");

    const tomorrow = new Date(2026, 11, 31, 4, 0, 0);
    const input = {
      now: tomorrow,
      storeId: STORE,
      products: PRODUCTS,
      categories: CATEGORIES,
      customers: CUSTOMERS,
      promotions: res.promosCreated,
      coupons: res.couponsCreated,
    };
    const promoRun = runAutoPromotions({ ...input, settings: res.promoSettings });
    const couponRun = runCoupons({ ...input, settings: res.couponSettings });
    expect(promoRun.created).toHaveLength(3);
    expect(promoRun.created.every((p) => p.autoDay === "2026-12-31")).toBe(true);
    expect(promoRun.created.some((p) => res.promosCreated.some((x) => x.id === p.id))).toBe(false);
    expect(promoRun.settings.lastRunDay).toBe("2026-12-31");
    expect(couponRun.created).toHaveLength(5);
    expect(couponRun.created.every((c) => c.autoDay === "2026-12-31")).toBe(true);
    expect(couponRun.settings.lastRunDay).toBe("2026-12-31");

    // to samo uruchomienie drugi raz tego dnia → nic nowego
    const again = runAutoPromotions({
      ...input,
      now: new Date(2026, 11, 31, 12, 0, 0),
      settings: promoRun.settings,
      promotions: [...res.promosCreated, ...promoRun.created],
    });
    expect(again.created).toHaveLength(0);
    const againC = runCoupons({
      ...input,
      now: new Date(2026, 11, 31, 12, 0, 0),
      settings: couponRun.settings,
      coupons: [...res.couponsCreated, ...couponRun.created],
    });
    expect(againC.created).toHaveLength(0);
    expect(dayKey(tomorrow)).toBe("2026-12-31");
  });
});
