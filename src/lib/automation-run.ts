// Uruchamianie automatu promocji i kuponów na magazynie danych (Supabase albo tryb lokalny).
// Wywoływane przy otwarciu kasy (uzupełnia zaległe dni) oraz z harmonogramu /api/cron/automation.
import type { Backend } from "./backend";
import {
  normalizeAutoPromoSettings,
  normalizeCouponSettings,
  runAutoPromotions,
  runBackfillAutomation,
  runCoupons,
} from "./automation";
import type { AutoPromoSettings, Coupon, CouponSettings, Promotion } from "./types";

export const AUTO_PROMO_SETTINGS_KEY = "auto_promo_settings";
export const COUPON_SETTINGS_KEY = "coupon_settings";

/** Sklep i pierwszy dzień jednorazowego backfillu (zaległe promocje systemowe i kupony). */
export const AUTO_BACKFILL_STORE_ID = "store_demo";
export const AUTO_BACKFILL_FROM_DAY = "2026-12-30";

export async function loadAutoPromoSettings(backend: Backend, storeId: string): Promise<AutoPromoSettings> {
  return normalizeAutoPromoSettings(await backend.getSetting(storeId, AUTO_PROMO_SETTINGS_KEY));
}

export async function loadCouponSettings(backend: Backend, storeId: string): Promise<CouponSettings> {
  return normalizeCouponSettings(await backend.getSetting(storeId, COUPON_SETTINGS_KEY));
}

export interface AutomationResult {
  promosCreated: Promotion[];
  couponsCreated: Coupon[];
  promoSettings: AutoPromoSettings;
  couponSettings: CouponSettings;
}

/** Jeden przebieg automatu dla sklepu: promocje systemowe + kupony (z uzupełnieniem zaległych dni). */
export async function runAutomationForStore(backend: Backend, storeId: string, now = new Date()): Promise<AutomationResult> {
  const [rawPromo, rawCoupon, promotions, products, categories, customers, coupons] = await Promise.all([
    backend.getSetting(storeId, AUTO_PROMO_SETTINGS_KEY),
    backend.getSetting(storeId, COUPON_SETTINGS_KEY),
    backend.listPromotions(storeId),
    backend.listProducts(storeId),
    backend.listCategories(storeId),
    backend.listCustomers(storeId),
    backend.listCoupons(storeId),
  ]);

  // Jednorazowy backfill zaległych dni (od 30.12.2026 do dziś) – sprawdzany po rekordach w bazie,
  // więc kolejne uruchomienia nie tworzą duplikatów (jeden dzień = jedna porcja).
  if (storeId === AUTO_BACKFILL_STORE_ID) {
    const backfill = runBackfillAutomation({
      now,
      fromDay: AUTO_BACKFILL_FROM_DAY,
      storeId,
      promoSettings: rawPromo,
      couponSettings: rawCoupon,
      products,
      categories,
      promotions,
      customers,
      coupons,
    });
    if (backfill.promosBackfilled) {
      for (const p of backfill.promosCreated) await backend.savePromotion(p);
      await backend.saveSetting(storeId, AUTO_PROMO_SETTINGS_KEY, backfill.promoSettings);
    }
    if (backfill.couponsBackfilled) {
      if (backfill.couponsCreated.length > 0) await backend.saveCoupons(backfill.couponsCreated);
      await backend.saveSetting(storeId, COUPON_SETTINGS_KEY, backfill.couponSettings);
    }
    return {
      promosCreated: backfill.promosCreated,
      couponsCreated: backfill.couponsCreated,
      promoSettings: backfill.promoSettings,
      couponSettings: backfill.couponSettings,
    };
  }

  const promoRun = runAutoPromotions({ now, settings: rawPromo, products, categories, promotions, storeId });
  const couponRun = runCoupons({ now, settings: rawCoupon, products, customers, coupons, storeId });

  if (promoRun.created.length > 0) {
    for (const p of promoRun.created) await backend.savePromotion(p);
  }
  if (couponRun.created.length > 0) await backend.saveCoupons(couponRun.created);

  const prevPromo = normalizeAutoPromoSettings(rawPromo);
  if (prevPromo.lastRunDay !== promoRun.settings.lastRunDay) {
    await backend.saveSetting(storeId, AUTO_PROMO_SETTINGS_KEY, promoRun.settings);
  }
  const prevCoupon = normalizeCouponSettings(rawCoupon);
  if (prevCoupon.lastRunDay !== couponRun.settings.lastRunDay) {
    await backend.saveSetting(storeId, COUPON_SETTINGS_KEY, couponRun.settings);
  }

  return {
    promosCreated: promoRun.created,
    couponsCreated: couponRun.created,
    promoSettings: promoRun.settings,
    couponSettings: couponRun.settings,
  };
}
