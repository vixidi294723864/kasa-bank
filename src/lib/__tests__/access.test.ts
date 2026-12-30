import { describe, expect, it } from "vitest";
import { tabsForRole } from "@/components/pos/ctx";
import type { Backend } from "@/lib/backend";
import {
  createAutoPromoForOwner,
  deleteAutoPromoForOwner,
  deleteCouponForOwner,
  saveAutoPromoSettingsForOwner,
  saveCouponForOwner,
  saveCouponSettingsForOwner,
  setAutoPromoActiveForOwner,
} from "@/lib/automation-actions";
import { OWNER_ONLY_MESSAGE, assertCanManageAutomation, canManageAutomation, canViewAutomation } from "@/lib/permissions";
import type { Category, Coupon, Customer, Product, Promotion, Staff } from "@/lib/types";

type Role = Pick<Staff, "role">;
const owner: Role = { role: "owner" };
const manager: Role = { role: "manager" };
const seller: Role = { role: "seller" };
const viewer: Role = { role: "viewer" };

const NOW = new Date(2026, 11, 30, 12, 0, 0);

function product(i: number): Product {
  return {
    id: `p${i}`,
    storeId: "s1",
    name: `Produkt ${i}`,
    price: 300 + i * 100,
    vat: 23,
    categoryId: "c1",
    image: "/x.webp",
    byWeight: false,
    unit: "szt",
    barcode: null,
  };
}

const PRODUCTS = Array.from({ length: 10 }, (_, i) => product(i + 1));
const CATEGORIES: Category[] = [{ id: "c1", storeId: "s1", name: "Sklep", emoji: "🛒", color: "#fff", order: 0 }];
const CUSTOMERS: Customer[] = [1, 2, 3].map((i) => ({
  id: `cus${i}`,
  storeId: "s1",
  firstName: "Klient",
  lastName: `Nr ${i}`,
  number: `1234567${i}`,
  points: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
}));

/** Prosty magazyn w pamięci do sprawdzania strażników warstwy danych. */
function fakeBackend() {
  const settings = new Map<string, unknown>();
  const promotions = new Map<string, Promotion>();
  const coupons = new Map<string, Coupon>();
  const backend = {
    async getSetting(storeId: string, key: string) {
      return settings.get(`${storeId}:${key}`) ?? null;
    },
    async saveSetting(storeId: string, key: string, value: unknown) {
      settings.set(`${storeId}:${key}`, value);
    },
    async savePromotion(p: Promotion) {
      promotions.set(p.id, p);
    },
    async deletePromotion(id: string) {
      promotions.delete(id);
    },
    async saveCoupon(c: Coupon) {
      coupons.set(c.id, c);
    },
    async saveCoupons(list: Coupon[]) {
      for (const c of list) coupons.set(c.id, c);
    },
    async deleteCoupon(id: string) {
      coupons.delete(id);
    },
  } as unknown as Backend;
  return { backend, settings, promotions, coupons };
}

function coupon(over: Partial<Coupon> = {}): Coupon {
  return {
    id: "kpn_test",
    storeId: "s1",
    customerId: "cus1",
    name: "Kupon ręczny",
    type: "amount",
    value: 200,
    productId: null,
    status: "active",
    createdAt: NOW.toISOString(),
    expiresAt: null,
    usedAt: null,
    source: "manual",
    ...over,
  };
}

describe("widoczność zakładek Auto promocje i Kupony", () => {
  it("właściciel i menedżer widzą oba systemy, sprzedawca i podgląd raportów nie", () => {
    const ids = (role: Staff["role"]) => tabsForRole(role).map((t) => t.id);
    expect(ids("owner")).toEqual(expect.arrayContaining(["auto", "kupony"]));
    expect(ids("manager")).toEqual(expect.arrayContaining(["auto", "kupony"]));
    expect(ids("seller")).not.toContain("auto");
    expect(ids("seller")).not.toContain("kupony");
    expect(ids("viewer")).not.toContain("auto");
    expect(ids("viewer")).not.toContain("kupony");
  });

  it("podgląd ma właściciel i menedżer; zarządzać może tylko właściciel", () => {
    for (const s of [owner, manager]) expect(canViewAutomation(s)).toBe(true);
    for (const s of [seller, viewer]) expect(canViewAutomation(s)).toBe(false);
    expect(canManageAutomation(owner)).toBe(true);
    for (const s of [manager, seller, viewer]) expect(canManageAutomation(s)).toBe(false);
    expect(() => assertCanManageAutomation(owner)).not.toThrow();
    for (const s of [manager, seller, viewer]) {
      expect(() => assertCanManageAutomation(s)).toThrow(OWNER_ONLY_MESSAGE);
    }
    expect(() => assertCanManageAutomation(null)).toThrow(OWNER_ONLY_MESSAGE);
  });
});

describe("uprawnienia po stronie danych: automat promocji", () => {
  it("menedżer może odczytać ustawienia, ale nie może ich zapisać ani uruchomić automatu", async () => {
    const { backend, settings, promotions } = fakeBackend();
    const enabled = {
      enabled: true,
      dailyCount: 2,
      allowedTypes: ["next_free"],
      minQtyMin: 1,
      minQtyMax: 2,
      extraQtyMin: 1,
      extraQtyMax: 1,
    };
    await expect(
      saveAutoPromoSettingsForOwner(manager, backend, { storeId: "s1", settings: enabled, products: PRODUCTS, categories: CATEGORIES, promotions: [], now: NOW }),
    ).rejects.toThrow(OWNER_ONLY_MESSAGE);
    await expect(
      saveAutoPromoSettingsForOwner(seller, backend, { storeId: "s1", settings: enabled, products: PRODUCTS, categories: CATEGORIES, promotions: [], now: NOW }),
    ).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(settings.size).toBe(0);
    expect(promotions.size).toBe(0);

    // Właściciel zapisuje ustawienia – od razu powstaje dzisiejsza porcja promocji.
    const first = await saveAutoPromoSettingsForOwner(owner, backend, {
      storeId: "s1",
      settings: enabled,
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: [],
      now: NOW,
    });
    expect(first.created).toHaveLength(2);
    for (const p of first.created) expect(p.source).toBe("auto");
    expect(settings.size).toBe(1);
    expect(promotions.size).toBe(2);

    // Menedżer widzi te dane (odczyt), ale nie może dopisać kolejnej promocji systemowej.
    await expect(
      createAutoPromoForOwner(manager, backend, {
        storeId: "s1",
        settings: first.settings,
        products: PRODUCTS,
        categories: CATEGORIES,
        promotions: [...first.created],
        now: NOW,
      }),
    ).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(promotions.size).toBe(2);

    const extra = await createAutoPromoForOwner(owner, backend, {
      storeId: "s1",
      settings: first.settings,
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: [...first.created],
      now: NOW,
    });
    expect(extra).not.toBeNull();
    expect(promotions.size).toBe(3);

    // Ponowny zapis ustawień tego samego dnia nie dubluje promocji.
    const second = await saveAutoPromoSettingsForOwner(owner, backend, {
      storeId: "s1",
      settings: first.settings,
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: [...promotions.values()],
      now: NOW,
    });
    expect(second.created).toHaveLength(0);
    expect(promotions.size).toBe(3);
  });

  it("menedżer nie może włączyć, wyłączyć ani usunąć promocji systemowej", async () => {
    const { backend, promotions } = fakeBackend();
    const out = await saveAutoPromoSettingsForOwner(owner, backend, {
      storeId: "s1",
      settings: { enabled: true, dailyCount: 1, allowedTypes: ["next_free"] },
      products: PRODUCTS,
      categories: CATEGORIES,
      promotions: [],
      now: NOW,
    });
    const promo = out.created[0];
    expect(promotions.get(promo.id)?.active).toBe(true);

    await expect(setAutoPromoActiveForOwner(manager, backend, promo, false)).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(promotions.get(promo.id)?.active).toBe(true);

    await expect(deleteAutoPromoForOwner(manager, backend, promo)).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(promotions.has(promo.id)).toBe(true);

    const off = await setAutoPromoActiveForOwner(owner, backend, promo, false);
    expect(off.active).toBe(false);
    expect(promotions.get(promo.id)?.active).toBe(false);

    await deleteAutoPromoForOwner(owner, backend, promo);
    expect(promotions.has(promo.id)).toBe(false);

    // Strażnik pilnuje też, żeby tą drogą nie usuwać promocji ręcznych.
    const manual = { ...promo, id: "prm_manual", source: "manual" as const };
    promotions.set(manual.id, manual);
    await expect(deleteAutoPromoForOwner(owner, backend, manual)).rejects.toThrow("To nie jest promocja systemowa.");
    expect(promotions.has(manual.id)).toBe(true);
  });
});

describe("uprawnienia po stronie danych: kupony", () => {
  it("menedżer nie zmieni ustawień, nie doda, nie anuluje ani nie usunie kuponu", async () => {
    const { backend, settings, coupons } = fakeBackend();
    const cfg = { enabled: true, dailyCount: 2, allowedTypes: ["amount"], maxPercent: 20, maxAmount: 500, validityDays: 2 };

    await expect(
      saveCouponSettingsForOwner(manager, backend, { storeId: "s1", settings: cfg, products: PRODUCTS, customers: CUSTOMERS, coupons: [], now: NOW }),
    ).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(settings.size).toBe(0);
    expect(coupons.size).toBe(0);

    await expect(saveCouponForOwner(manager, backend, coupon())).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(coupons.size).toBe(0);

    // Właściciel: ustawienia + automat przydziela 2 kupony.
    const out = await saveCouponSettingsForOwner(owner, backend, {
      storeId: "s1",
      settings: cfg,
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: [],
      now: NOW,
    });
    expect(out.created).toHaveLength(2);
    for (const c of out.created) expect(c.source).toBe("auto");
    expect(coupons.size).toBe(2);
    expect(settings.size).toBe(1);

    // Menedżer widzi listę (odczyt), ale nie anuluje ani nie usuwa kuponu.
    const target = out.created[0];
    await expect(saveCouponForOwner(manager, backend, { ...target, status: "cancelled" })).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(coupons.get(target.id)?.status).toBe("active");
    await expect(deleteCouponForOwner(manager, backend, target.id)).rejects.toThrow(OWNER_ONLY_MESSAGE);
    expect(coupons.has(target.id)).toBe(true);

    // Właściciel dodaje kupon ręczny, anuluje i usuwa.
    const manual = coupon();
    await saveCouponForOwner(owner, backend, manual);
    expect(coupons.get(manual.id)?.name).toBe("Kupon ręczny");
    await saveCouponForOwner(owner, backend, { ...manual, status: "cancelled" });
    expect(coupons.get(manual.id)?.status).toBe("cancelled");
    await deleteCouponForOwner(owner, backend, manual.id);
    expect(coupons.has(manual.id)).toBe(false);

    // Druga porcja tego samego dnia nie dubluje kuponów.
    const again = await saveCouponSettingsForOwner(owner, backend, {
      storeId: "s1",
      settings: out.settings,
      products: PRODUCTS,
      customers: CUSTOMERS,
      coupons: [...coupons.values()],
      now: NOW,
    });
    expect(again.created).toHaveLength(0);
  });
});
