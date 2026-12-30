// Operacje zapisu dla automatu promocji i kuponów – z egzekwowaniem uprawnień po stronie danych.
// Każda zmiana ustawień, promocji systemowej albo kuponu (dodanie, anulowanie, usunięcie) wymaga roli właściciela.
// Sama obsługa kuponu przy kasie (oznaczenie jako użyty po zapłacie) nie przechodzi tędy – to czynność sprzedaży.
import {
  addDaysKey,
  dayKey,
  generateOneAutoPromo,
  normalizeAutoPromoSettings,
  normalizeCouponSettings,
  runAutoPromotions,
  runCoupons,
} from "./automation";
import { AUTO_PROMO_SETTINGS_KEY, COUPON_SETTINGS_KEY } from "./automation-run";
import type { Backend } from "./backend";
import { assertCanManageAutomation } from "./permissions";
import { promoExhausted } from "./promotions";
import type {
  AutoPromoSettings,
  Category,
  Coupon,
  CouponSettings,
  Customer,
  Product,
  Promotion,
  Staff,
} from "./types";

/** Zapis ustawień automatu promocji (właściciel) + od razu uzupełnienie dzisiejszego dnia. */
export async function saveAutoPromoSettingsForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  input: {
    storeId: string;
    settings: unknown;
    products: Product[];
    categories: Category[];
    promotions: Promotion[];
    now?: Date;
  },
): Promise<{ settings: AutoPromoSettings; created: Promotion[] }> {
  assertCanManageAutomation(staff);
  const now = input.now ?? new Date();
  const prev = normalizeAutoPromoSettings(await backend.getSetting(input.storeId, AUTO_PROMO_SETTINGS_KEY));
  const clean = normalizeAutoPromoSettings(input.settings);
  // Pierwsze włączenie automatu generuje od razu dzisiejszą porcję promocji.
  const runSettings = {
    ...clean,
    lastRunDay: !prev.enabled && clean.enabled ? addDaysKey(dayKey(now), -1) : clean.lastRunDay,
  };
  const out = runAutoPromotions({
    now,
    settings: runSettings,
    products: input.products,
    categories: input.categories,
    promotions: input.promotions,
    storeId: input.storeId,
  });
  for (const p of out.created) await backend.savePromotion(p);
  await backend.saveSetting(input.storeId, AUTO_PROMO_SETTINGS_KEY, out.settings);
  return { settings: out.settings, created: out.created };
}

/** Ręczne dodanie jednej promocji systemowej (tylko właściciel). */
export async function createAutoPromoForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  input: {
    storeId: string;
    settings: unknown;
    products: Product[];
    categories: Category[];
    promotions: Promotion[];
    now?: Date;
  },
): Promise<Promotion | null> {
  assertCanManageAutomation(staff);
  const p = generateOneAutoPromo({
    now: input.now,
    settings: input.settings,
    products: input.products,
    categories: input.categories,
    promotions: input.promotions,
    storeId: input.storeId,
  });
  if (!p) return null;
  await backend.savePromotion(p);
  return p;
}

/** Włączenie/wyłączenie promocji systemowej (tylko właściciel). */
export async function setAutoPromoActiveForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  promotion: Promotion,
  active: boolean,
): Promise<Promotion> {
  assertCanManageAutomation(staff);
  if (promotion.source !== "auto") throw new Error("To nie jest promocja systemowa.");
  if (active && promoExhausted(promotion)) {
    throw new Error("Promocja wykorzystała limit użyć – zwiększ limit w edycji, aby działała dalej.");
  }
  const next: Promotion = { ...promotion, active };
  await backend.savePromotion(next);
  return next;
}

/** Usunięcie promocji systemowej (tylko właściciel). */
export async function deleteAutoPromoForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  promotion: Promotion,
): Promise<void> {
  assertCanManageAutomation(staff);
  if (promotion.source !== "auto") throw new Error("To nie jest promocja systemowa.");
  await backend.deletePromotion(promotion.id);
}

/** Zapis ustawień kuponów (właściciel) + od razu przydział dzisiejszej porcji kuponów. */
export async function saveCouponSettingsForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  input: {
    storeId: string;
    settings: unknown;
    products: Product[];
    customers: Customer[];
    coupons: Coupon[];
    now?: Date;
  },
): Promise<{ settings: CouponSettings; created: Coupon[] }> {
  assertCanManageAutomation(staff);
  const now = input.now ?? new Date();
  const prev = normalizeCouponSettings(await backend.getSetting(input.storeId, COUPON_SETTINGS_KEY));
  const clean = normalizeCouponSettings(input.settings);
  // Pierwsze włączenie automatu przydziela od razu dzisiejszą porcję kuponów.
  const runSettings = {
    ...clean,
    lastRunDay: !prev.enabled && clean.enabled ? addDaysKey(dayKey(now), -1) : clean.lastRunDay,
  };
  const out = runCoupons({
    now,
    settings: runSettings,
    products: input.products,
    customers: input.customers,
    coupons: input.coupons,
    storeId: input.storeId,
  });
  if (out.created.length > 0) await backend.saveCoupons(out.created);
  await backend.saveSetting(input.storeId, COUPON_SETTINGS_KEY, out.settings);
  return { settings: out.settings, created: out.created };
}

/** Dodanie / anulowanie / przywrócenie kuponu ręcznego (tylko właściciel). */
export async function saveCouponForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  coupon: Coupon,
): Promise<Coupon> {
  assertCanManageAutomation(staff);
  await backend.saveCoupon(coupon);
  return coupon;
}

/** Usunięcie kuponu (tylko właściciel). */
export async function deleteCouponForOwner(
  staff: Pick<Staff, "role"> | null | undefined,
  backend: Backend,
  couponId: string,
): Promise<void> {
  assertCanManageAutomation(staff);
  await backend.deleteCoupon(couponId);
}
