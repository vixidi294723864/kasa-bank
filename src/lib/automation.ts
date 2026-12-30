// Automat promocji i kuponów: losowe generowanie promocji systemowych oraz przydział kuponów klientom.
// Czyste funkcje z powtarzalnym losowaniem (ziarno z dnia i sklepu) – łatwe do testowania.
import { couponName, COUPON_TYPES } from "./coupons";
import { newId } from "./ids";
import { isPromoUsable, promoDescription } from "./promotions";
import type {
  AutoPromoType,
  AutoPromoSettings,
  Category,
  Coupon,
  CouponSettings,
  CouponType,
  Customer,
  Product,
  Promotion,
} from "./types";

export const AUTO_PROMO_TYPES: AutoPromoType[] = [
  "next_free",
  "next_penny",
  "next_percent",
  "next_price",
  "next_amount",
  "percent",
  "amount_per_unit",
  "bundle_price",
];

export const AUTO_PROMO_TYPE_LABEL: Record<AutoPromoType, string> = {
  next_free: "Kup N + M gratis",
  next_penny: "Kup N + M za 1 grosz",
  next_percent: "Kup N + M procent taniej",
  next_price: "Kup N + M za stałą cenę",
  next_amount: "Kup N + M kwota taniej",
  percent: "Procent od ilości sztuk",
  amount_per_unit: "Kwota taniej na sztuce",
  bundle_price: "N sztuk za stałą cenę",
};

export function defaultAutoPromoSettings(): AutoPromoSettings {
  return {
    enabled: false,
    dailyCount: 3,
    maxPercent: 50,
    maxAmount: 0,
    allowedTypes: [...AUTO_PROMO_TYPES],
    minQtyMin: 1,
    minQtyMax: 3,
    extraQtyMin: 1,
    extraQtyMax: 2,
    durationDays: 3,
    maxUses: 0,
    excludedCategoryIds: [],
    excludedProductIds: [],
    lastRunDay: null,
  };
}

export function defaultCouponSettings(): CouponSettings {
  return {
    enabled: false,
    dailyCount: 5,
    allowedTypes: [...COUPON_TYPES],
    maxPercent: 30,
    maxAmount: 1000,
    validityDays: 2,
    lastRunDay: null,
  };
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function uniqueStrings(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0))];
}

/** Uzupełnia brakujące pola ustawień automatu promocji i pilnuje zakresów. */
export function normalizeAutoPromoSettings(raw: unknown): AutoPromoSettings {
  const d = defaultAutoPromoSettings();
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const types = uniqueStrings(r.allowedTypes).filter((t): t is AutoPromoType => (AUTO_PROMO_TYPES as string[]).includes(t));
  const minQtyMin = clampInt(r.minQtyMin, 1, 99, d.minQtyMin);
  const minQtyMax = Math.max(minQtyMin, clampInt(r.minQtyMax, 1, 99, d.minQtyMax));
  const extraQtyMin = clampInt(r.extraQtyMin, 1, 99, d.extraQtyMin);
  const extraQtyMax = Math.max(extraQtyMin, clampInt(r.extraQtyMax, 1, 99, d.extraQtyMax));
  return {
    enabled: Boolean(r.enabled),
    dailyCount: clampInt(r.dailyCount, 0, 20, d.dailyCount),
    maxPercent: clampInt(r.maxPercent, 1, 100, d.maxPercent),
    maxAmount: clampInt(r.maxAmount, 0, 100_000_000, d.maxAmount),
    allowedTypes: types.length > 0 ? types : d.allowedTypes,
    minQtyMin,
    minQtyMax,
    extraQtyMin,
    extraQtyMax,
    durationDays: clampInt(r.durationDays, 0, 365, d.durationDays),
    maxUses: clampInt(r.maxUses, 0, 1_000_000, d.maxUses),
    excludedCategoryIds: uniqueStrings(r.excludedCategoryIds),
    excludedProductIds: uniqueStrings(r.excludedProductIds),
    lastRunDay: typeof r.lastRunDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.lastRunDay) ? r.lastRunDay : null,
  };
}

/** Uzupełnia brakujące pola ustawień kuponów i pilnuje zakresów. */
export function normalizeCouponSettings(raw: unknown): CouponSettings {
  const d = defaultCouponSettings();
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const types = uniqueStrings(r.allowedTypes).filter((t): t is CouponType => (COUPON_TYPES as string[]).includes(t));
  let validityDays: number | null;
  if (r.validityDays === null || r.validityDays === undefined || r.validityDays === "") validityDays = r.validityDays === undefined ? d.validityDays : null;
  else validityDays = clampInt(r.validityDays, 1, 365, d.validityDays ?? 2);
  return {
    enabled: Boolean(r.enabled),
    dailyCount: clampInt(r.dailyCount, 0, 50, d.dailyCount),
    allowedTypes: types.length > 0 ? types : d.allowedTypes,
    maxPercent: clampInt(r.maxPercent, 1, 100, d.maxPercent),
    maxAmount: clampInt(r.maxAmount, 0, 100_000_000, d.maxAmount),
    validityDays,
    lastRunDay: typeof r.lastRunDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.lastRunDay) ? r.lastRunDay : null,
  };
}

/* ------------------------------ daty i losowość ------------------------------ */

/** Klucz dnia w czasie lokalnym (YYYY-MM-DD). */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function keyToDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysKey(key: string, days: number): string {
  const d = keyToDate(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

/** Dni do uzupełnienia: od dnia po ostatnim uruchomieniu do dziś (maks. 14 zaległych dni). */
export function daysToFill(lastRunDay: string | null, todayKey: string): string[] {
  if (!lastRunDay) return [todayKey];
  if (lastRunDay >= todayKey) return [];
  const out: string[] = [];
  let cur = addDaysKey(lastRunDay, 1);
  let guard = 0;
  while (cur <= todayKey && guard < 400) {
    out.push(cur);
    cur = addDaysKey(cur, 1);
    guard++;
  }
  return out.slice(-14);
}

/** Koniec dnia + liczba dni ważności (czas lokalny, 23:59:59). 0 = bez terminu. */
export function expiryFromDay(day: string, days: number): string | null {
  if (days <= 0) return null;
  const d = keyToDate(day);
  d.setHours(23, 59, 59, 0);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function int(rand: () => number, min: number, max: number): number {
  const lo = Math.floor(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(rand() * (hi - lo + 1));
}

function pickOne<T>(rand: () => number, arr: T[]): T {
  return arr[Math.min(arr.length - 1, Math.floor(rand() * arr.length))];
}

function pctChoice(rand: () => number, maxPercent: number): number {
  const cap = Math.max(1, Math.min(100, Math.floor(maxPercent)));
  const upper = Math.min(cap, 50);
  if (upper < 5) return cap;
  return pickOne(rand, [5, 10, 15, 20, 25, 30, 40, 50].filter((v) => v <= upper));
}

/* ------------------------------ promocje systemowe ------------------------------ */

const PLACEHOLDER = "__auto_placeholder__";

function isProductOnlyType(type: AutoPromoType): boolean {
  return type.startsWith("next_") || type === "bundle_price";
}

function eligibleProducts(
  settings: AutoPromoSettings,
  products: Product[],
  used: Set<string>,
  type: AutoPromoType,
): Product[] {
  return products.filter((p) => {
    if (used.has(p.id)) return false;
    if (settings.excludedProductIds.includes(p.id)) return false;
    if (settings.excludedCategoryIds.includes(p.categoryId)) return false;
    if (p.price <= 0) return false;
    if (isProductOnlyType(type) && p.byWeight) return false;
    return true;
  });
}

function buildAutoPromo(
  settings: AutoPromoSettings,
  categories: Category[],
  products: Product[],
  product: Product,
  type: AutoPromoType,
  rand: () => number,
  day: string,
  storeId: string,
): Promotion | null {
  const maxPct = Math.max(1, Math.min(100, settings.maxPercent));
  const maxAmt = Math.max(0, settings.maxAmount);
  const price = product.price;
  const n = int(rand, settings.minQtyMin, settings.minQtyMax);
  const m = int(rand, settings.extraQtyMin, settings.extraQtyMax);
  const pct = pctChoice(rand, maxPct);

  const promo: Promotion = {
    id: newId("prm"),
    storeId,
    name: PLACEHOLDER,
    kind: "product",
    active: true,
    productId: product.id,
    mode: "always",
    minQty: Math.max(1, n),
    extraQty: 1,
    discountType: "percent",
    value: 0,
    source: "auto",
    expiresAt: expiryFromDay(day, settings.durationDays),
    usageLimit: settings.maxUses > 0 ? settings.maxUses : null,
    usageCount: 0,
    autoDay: day,
  };

  if (isProductOnlyType(type)) {
    promo.mode = "quantity";
    promo.extraQty = Math.max(1, m);
  }

  const perUnitCap = maxAmt > 0 ? Math.max(0, Math.floor(maxAmt / (type.startsWith("next_") ? Math.max(1, m) : 1))) : Infinity;

  if (type === "next_free") {
    promo.discountType = "next_free";
    promo.value = 0;
  } else if (type === "next_penny") {
    if (price <= 1) return null;
    promo.discountType = "next_penny";
    promo.value = 0;
  } else if (type === "next_percent") {
    let eff = pct;
    if (maxAmt > 0) eff = Math.min(eff, Math.floor((perUnitCap * 100) / price));
    if (eff < 1) return null;
    promo.discountType = "next_percent";
    promo.value = Math.min(100, eff);
  } else if (type === "next_price") {
    let saving = Math.round((price * pct) / 100);
    if (maxAmt > 0) saving = Math.min(saving, perUnitCap);
    saving = Math.min(saving, price - 1);
    if (saving < 1) return null;
    promo.discountType = "next_price";
    promo.value = price - saving;
  } else if (type === "next_amount") {
    let saving = Math.round((price * pct) / 100);
    if (maxAmt > 0) saving = Math.min(saving, perUnitCap);
    saving = Math.min(saving, price - 1);
    if (saving < 1) return null;
    promo.discountType = "next_amount";
    promo.value = saving;
  } else if (type === "percent") {
    let eff = pct;
    if (maxAmt > 0) eff = Math.min(eff, Math.floor((maxAmt * 100) / price));
    if (eff < 1) return null;
    promo.discountType = "percent";
    promo.value = Math.min(100, eff);
    promo.mode = rand() < 0.5 ? "always" : "quantity";
    promo.minQty = promo.mode === "quantity" ? Math.max(2, n) : 1;
  } else if (type === "amount_per_unit") {
    let saving = Math.round((price * pct) / 100);
    if (maxAmt > 0) saving = Math.min(saving, maxAmt);
    saving = Math.min(saving, price - 1);
    if (saving < 1) return null;
    promo.discountType = "amount_per_unit";
    promo.value = saving;
    promo.mode = rand() < 0.5 ? "always" : "quantity";
    promo.minQty = promo.mode === "quantity" ? Math.max(2, n) : 1;
  } else if (type === "bundle_price") {
    const qty = Math.max(2, n);
    const total = qty * price;
    let saving = Math.round((total * pct) / 100);
    if (maxAmt > 0) saving = Math.min(saving, maxAmt);
    saving = Math.min(saving, total - 1);
    if (saving < 1) return null;
    promo.discountType = "bundle_price";
    promo.mode = "quantity";
    promo.minQty = qty;
    promo.extraQty = 1;
    promo.value = total - saving;
  } else {
    return null;
  }

  promo.name = `Auto: ${promoDescription(promo, products, categories)}`;
  return promo;
}

function usedProductIdsFrom(promotions: Promotion[], todayKey: string): Set<string> {
  const used = new Set<string>();
  const cutoff = addDaysKey(todayKey, -7);
  for (const p of promotions) {
    if (p.source !== "auto" || p.kind !== "product" || !p.productId) continue;
    if (p.autoDay && p.autoDay >= cutoff) used.add(p.productId);
    else if (isPromoUsable(p)) used.add(p.productId);
  }
  return used;
}

function generateOneForDay(input: {
  settings: AutoPromoSettings;
  products: Product[];
  categories: Category[];
  storeId: string;
  used: Set<string>;
  rand: () => number;
  day: string;
}): Promotion | null {
  const types = input.settings.allowedTypes.filter((t) => (AUTO_PROMO_TYPES as string[]).includes(t));
  if (types.length === 0) return null;
  for (let attempt = 0; attempt < 16; attempt++) {
    const type = pickOne(input.rand, types);
    const pool = eligibleProducts(input.settings, input.products, input.used, type);
    if (pool.length === 0) continue;
    const product = pickOne(input.rand, pool);
    const promo = buildAutoPromo(input.settings, input.categories, input.products, product, type, input.rand, input.day, input.storeId);
    if (promo) {
      input.used.add(product.id);
      return promo;
    }
    // Ten produkt nie pasuje do rodzaju promocji (np. cena za niska) – próbujemy inny losowy typ/produkt.
  }
  return null;
}

export interface AutoPromoRun {
  settings: AutoPromoSettings;
  created: Promotion[];
}

/**
 * Uruchamia automat promocji: uzupełnia zaległe dni (od ostatniego uruchomienia do dziś)
 * i generuje dailyCount nowych promocji systemowych na każdy dzień.
 */
export function runAutoPromotions(input: {
  now: Date;
  settings: unknown;
  products: Product[];
  categories: Category[];
  promotions: Promotion[];
  storeId: string;
}): AutoPromoRun {
  const settings = normalizeAutoPromoSettings(input.settings);
  const todayKey = dayKey(input.now);
  const created: Promotion[] = [];
  if (!settings.enabled || settings.dailyCount <= 0) {
    return { settings: { ...settings, lastRunDay: todayKey }, created };
  }
  const used = usedProductIdsFrom(input.promotions, todayKey);
  const days = daysToFill(settings.lastRunDay, todayKey);
  let seq = 0;
  for (const day of days) {
    const rand = mulberry32(hashStr(`promo|${input.storeId}|${day}|${seq++}`));
    for (let i = 0; i < settings.dailyCount; i++) {
      const p = generateOneForDay({
        settings,
        products: input.products,
        categories: input.categories,
        storeId: input.storeId,
        used,
        rand,
        day,
      });
      if (!p) break;
      created.push(p);
    }
  }
  return { settings: { ...settings, lastRunDay: todayKey }, created };
}

/** Ręczne dodanie jednej promocji systemowej (z ustawień właściciela, losowo). */
export function generateOneAutoPromo(input: {
  now?: Date;
  settings: unknown;
  products: Product[];
  categories: Category[];
  promotions: Promotion[];
  storeId: string;
}): Promotion | null {
  const settings = normalizeAutoPromoSettings(input.settings);
  const now = input.now ?? new Date();
  const todayKey = dayKey(now);
  const used = usedProductIdsFrom(input.promotions, todayKey);
  const rand = mulberry32(hashStr(`one|${input.storeId}|${now.getTime()}|${Math.floor(Math.random() * 1e9)}`));
  return generateOneForDay({
    settings,
    products: input.products,
    categories: input.categories,
    storeId: input.storeId,
    used,
    rand,
    day: todayKey,
  });
}

/* ------------------------------ kupony ------------------------------ */

function couponIssueTime(day: string, todayKey: string, now: Date): number {
  if (day === todayKey) return now.getTime();
  return keyToDate(day).getTime();
}

function generateCouponForDay(input: {
  settings: CouponSettings;
  products: Product[];
  customers: Customer[];
  storeId: string;
  rand: () => number;
  day: string;
  todayKey: string;
  now: Date;
  usedCustomers: Set<string>;
}): Coupon | null {
  const s = input.settings;
  const eligibleCustomers = input.customers.filter((c) => c.number.trim().length > 0 && !input.usedCustomers.has(c.id));
  if (eligibleCustomers.length === 0) return null;
  const types = s.allowedTypes.filter((t) => (COUPON_TYPES as string[]).includes(t));
  if (types.length === 0) return null;
  const maxPct = Math.max(1, Math.min(100, s.maxPercent));
  const maxAmt = Math.max(0, s.maxAmount);

  for (let attempt = 0; attempt < 16; attempt++) {
    const type = pickOne(input.rand, types);
    const needProduct = type !== "percent" && type !== "amount";
    const pool = input.products.filter((p) => p.price > 0 && (!needProduct || !p.byWeight));
    if (needProduct && pool.length === 0) continue;
    const allowCartPercent = type === "percent" && maxAmt <= 0 && input.rand() < 0.5;
    const product = needProduct || (type === "percent" && !allowCartPercent) ? pickOne(input.rand, pool) : null;
    if (needProduct && !product) continue;

    const pct = pctChoice(input.rand, maxPct);
    let value = 0;
    let minQty: number | undefined;
    let extraQty: number | undefined;

    if (type === "percent") {
      let eff = pct;
      if (product && maxAmt > 0) eff = Math.min(eff, Math.floor((maxAmt * 100) / product.price));
      if (eff < 1) continue;
      value = Math.min(100, eff);
    } else if (type === "amount") {
      const cap = maxAmt > 0 ? maxAmt : 2000;
      const choices = [100, 200, 300, 500, 1000, 2000].filter((v) => v <= cap);
      value = choices.length > 0 ? pickOne(input.rand, choices) : cap;
      if (value < 1) continue;
    } else if (type === "bundle_price") {
      if (!product) continue;
      const qty = pickOne(input.rand, [2, 3]);
      const total = qty * product.price;
      let saving = Math.round((total * pct) / 100);
      if (maxAmt > 0) saving = Math.min(saving, maxAmt);
      saving = Math.min(saving, total - 1);
      if (saving < 1) continue;
      minQty = qty;
      value = total - saving;
    } else if (type === "next_free") {
      if (!product) continue;
      minQty = pickOne(input.rand, [1, 2, 3]);
      extraQty = pickOne(input.rand, [1, 2]);
      value = 0;
    } else if (type === "free_product") {
      if (!product) continue;
      value = 0;
    } else if (type === "penny_product") {
      if (!product || product.price <= 1) continue;
      value = 0;
    } else if (type === "zloty_product") {
      if (!product || product.price <= 100) continue;
      value = 0;
    } else {
      continue;
    }

    const customer = pickOne(input.rand, eligibleCustomers);
    input.usedCustomers.add(customer.id);
    const issueMs = couponIssueTime(input.day, input.todayKey, input.now);
    const createdAt = new Date(issueMs).toISOString();
    const expiresAt = s.validityDays == null ? null : new Date(issueMs + s.validityDays * 86_400_000).toISOString();
    return {
      id: newId("kpn"),
      storeId: input.storeId,
      customerId: customer.id,
      name: couponName(type, value, product, minQty, extraQty),
      type,
      value,
      productId: product ? product.id : null,
      minQty,
      extraQty,
      status: "active",
      createdAt,
      expiresAt,
      usedAt: null,
      usedReceiptId: null,
      source: "auto",
      autoDay: input.day,
    };
  }
  return null;
}

export interface CouponRun {
  settings: CouponSettings;
  created: Coupon[];
}

/** Uruchamia automat kuponów: uzupełnia zaległe dni i przydziela dailyCount kuponów dziennie. */
export function runCoupons(input: {
  now: Date;
  settings: unknown;
  products: Product[];
  customers: Customer[];
  coupons: Coupon[];
  storeId: string;
}): CouponRun {
  const settings = normalizeCouponSettings(input.settings);
  const todayKey = dayKey(input.now);
  const created: Coupon[] = [];
  if (!settings.enabled || settings.dailyCount <= 0) {
    return { settings: { ...settings, lastRunDay: todayKey }, created };
  }
  const days = daysToFill(settings.lastRunDay, todayKey);
  let seq = 0;
  for (const day of days) {
    const rand = mulberry32(hashStr(`coupon|${input.storeId}|${day}|${seq++}`));
    const usedCustomers = new Set<string>();
    for (let i = 0; i < settings.dailyCount; i++) {
      const c = generateCouponForDay({
        settings,
        products: input.products,
        customers: input.customers,
        storeId: input.storeId,
        rand,
        day,
        todayKey,
        now: input.now,
        usedCustomers,
      });
      if (!c) break;
      created.push(c);
    }
  }
  return { settings: { ...settings, lastRunDay: todayKey }, created };
}

/** Losowy klient z ważną kartą (dla ręcznego dodawania kuponu – podpowiedź). */
export function randomCustomerWithCard(customers: Customer[], rand: () => number = Math.random): Customer | null {
  const list = customers.filter((c) => c.number.trim().length > 0);
  if (list.length === 0) return null;
  return pickOne(rand, list);
}

/* ------------------------------ zaległy backfill (jednorazowy) ------------------------------ */

/** Data (czas lokalny, południe) dla klucza dnia YYYY-MM-DD. */
export function dayToDate(key: string): Date {
  return keyToDate(key);
}

/** Lista dni od `fromDay` do `todayKey` włącznie (maks. `maxDays` ostatnich dni). */
export function backfillDays(fromDay: string, todayKey: string, maxDays = 14): string[] {
  if (fromDay > todayKey) return [];
  const out: string[] = [];
  let cur = fromDay;
  let guard = 0;
  while (cur <= todayKey && guard < 400) {
    out.push(cur);
    cur = addDaysKey(cur, 1);
    guard++;
  }
  return out.slice(-Math.max(1, maxDays));
}

/**
 * Ustawienia użyte do backfillu: zapisane ustawienia, gdy automat jest włączony i ma porcję dzienną;
 * w przeciwnym razie rozsądne domyślne włączone (promocje: 3/dzień, max 30%, ważność 3 dni;
 * kupony: 5/dzień, max 30%, max 10 zł, ważność 2 dni).
 */
export function effectiveBackfillPromoSettings(raw: unknown): AutoPromoSettings {
  const s = normalizeAutoPromoSettings(raw);
  if (s.enabled && s.dailyCount > 0) return { ...s, enabled: true };
  return { ...defaultAutoPromoSettings(), enabled: true, dailyCount: 3, maxPercent: 30, durationDays: 3 };
}

export function effectiveBackfillCouponSettings(raw: unknown): CouponSettings {
  const s = normalizeCouponSettings(raw);
  if (s.enabled && s.dailyCount > 0) return { ...s, enabled: true };
  return { ...defaultCouponSettings(), enabled: true, dailyCount: 5, maxPercent: 30, maxAmount: 1000, validityDays: 2 };
}

export interface BackfillResult {
  promosCreated: Promotion[];
  couponsCreated: Coupon[];
  promoSettings: AutoPromoSettings;
  couponSettings: CouponSettings;
  promoSettingsChanged: boolean;
  couponSettingsChanged: boolean;
  promosBackfilled: boolean;
  couponsBackfilled: boolean;
}

/**
 * Backfill automatu za dni od `fromDay` do dziś (włącznie).
 * Idempotentny: dzień, za który istnieje już porcja automatyczna (source = "auto", autoDay = dzień),
 * nie jest generowany ponownie (jeden dzień = jedna porcja). Po backfillu zapisane ustawienia są
 * włączone z lastRunDay = dziś, więc kolejne (przyszłe) dni działa automat zwykłym przebiegiem.
 */
export function runBackfillAutomation(input: {
  now: Date;
  fromDay: string;
  storeId: string;
  promoSettings: unknown;
  couponSettings: unknown;
  products: Product[];
  categories: Category[];
  promotions: Promotion[];
  customers: Customer[];
  coupons: Coupon[];
}): BackfillResult {
  const todayKey = dayKey(input.now);
  const days = backfillDays(input.fromDay, todayKey);
  const rawPromo = normalizeAutoPromoSettings(input.promoSettings);
  const rawCoupon = normalizeCouponSettings(input.couponSettings);

  const promosBackfilled = !input.promotions.some((p) => p.source === "auto" && p.autoDay === input.fromDay);
  const couponsBackfilled = !input.coupons.some((c) => c.source === "auto" && c.autoDay === input.fromDay);

  let promoSettings = rawPromo;
  let couponSettings = rawCoupon;
  let promoSettingsChanged = false;
  let couponSettingsChanged = false;
  const promosCreated: Promotion[] = [];
  const couponsCreated: Coupon[] = [];

  if (promosBackfilled) {
    const eff = effectiveBackfillPromoSettings(input.promoSettings);
    let existing = [...input.promotions];
    for (const day of days) {
      if (existing.some((p) => p.source === "auto" && p.autoDay === day)) continue;
      const run = runAutoPromotions({
        now: dayToDate(day),
        settings: { ...eff, lastRunDay: addDaysKey(day, -1) },
        products: input.products,
        categories: input.categories,
        promotions: existing,
        storeId: input.storeId,
      });
      const created = run.created.filter((p) => p.autoDay === day);
      existing = [...existing, ...created];
      promosCreated.push(...created);
    }
    promoSettings = { ...eff, lastRunDay: todayKey };
    promoSettingsChanged = true;
  }

  if (couponsBackfilled) {
    const eff = effectiveBackfillCouponSettings(input.couponSettings);
    let existing = [...input.coupons];
    for (const day of days) {
      if (existing.some((c) => c.source === "auto" && c.autoDay === day)) continue;
      const run = runCoupons({
        now: day === todayKey ? input.now : dayToDate(day),
        settings: { ...eff, lastRunDay: addDaysKey(day, -1) },
        products: input.products,
        customers: input.customers,
        coupons: existing,
        storeId: input.storeId,
      });
      const created = run.created.filter((c) => c.autoDay === day);
      existing = [...existing, ...created];
      couponsCreated.push(...created);
    }
    couponSettings = { ...eff, lastRunDay: todayKey };
    couponSettingsChanged = true;
  }

  return {
    promosCreated,
    couponsCreated,
    promoSettings,
    couponSettings,
    promoSettingsChanged,
    couponSettingsChanged,
    promosBackfilled,
    couponsBackfilled,
  };
}
