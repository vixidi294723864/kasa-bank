import { NextRequest, NextResponse } from "next/server";
import { requestAllowed, rpc, sessionHash, useOnePin, validIdentifier } from "@/lib/kasa-pin-server";
import { workFromSnapshot, type WorkSnapshot } from "@/lib/kasa-work-server";
import { couponFromRow, couponToRow, promotionFromRow, promotionToRow } from "@/lib/supabase-backend";
import { normalizeAutoPromoSettings, normalizeCouponSettings } from "@/lib/automation";
import { couponNeedsProduct, COUPON_TYPES } from "@/lib/coupons";
import { AUTO_PROMO_SETTINGS_KEY, COUPON_SETTINGS_KEY } from "@/lib/automation-run";
import type { Coupon, Promotion, PromotionKind, PromotionScope, PromotionDiscountType, CouponType, AutoPromoSettings, CouponSettings } from "@/lib/types";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
function validate(condition: unknown, message = "Sprawdź dane promocji lub kuponu."): asserts condition {
  if (!condition) throw Error(message);
}
const PROMO_KINDS: PromotionKind[] = ["product", "cart", "loyalty"];
const PROMO_SCOPES: PromotionScope[] = ["all", "product", "category", "category_except"];
const PROMO_DISCOUNTS: PromotionDiscountType[] = ["percent", "amount", "amount_per_unit", "bundle_price", "next_free", "next_penny", "next_percent", "next_price", "next_amount"];
const isoOrNull = (v: unknown) => v == null || (typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v)));

function promotionRow(item: Record<string, unknown>, storeId: string): Record<string, unknown> {
  validate(validIdentifier(item.id));
  validate(typeof item.name === "string" && item.name.trim().length >= 1 && item.name.length <= 150);
  validate(PROMO_KINDS.includes(item.kind as PromotionKind));
  validate(typeof item.active === "boolean");
  const productId = item.productId == null || item.productId === "" ? null : item.productId;
  const categoryId = item.categoryId == null || item.categoryId === "" ? null : item.categoryId;
  validate(productId === null || validIdentifier(productId));
  validate(categoryId === null || validIdentifier(categoryId));
  const kind = item.kind as PromotionKind;
  validate(kind !== "product" || productId !== null);
  const scope = PROMO_SCOPES.includes(item.scope as PromotionScope) ? (item.scope as PromotionScope) : "all";
  validate(item.scope == null || PROMO_SCOPES.includes(item.scope as PromotionScope));
  validate(!["category", "category_except"].includes(scope) || categoryId !== null);
  validate(!(kind === "loyalty" && scope === "product") || productId !== null);
  const mode = item.mode === "quantity" ? "quantity" : "always";
  const minQty = item.minQty == null ? 1 : Number(item.minQty);
  const extraQty = item.extraQty == null ? 1 : Number(item.extraQty);
  const threshold = item.threshold == null ? 0 : Number(item.threshold);
  validate(Number.isFinite(minQty) && minQty >= 1 && minQty <= 999);
  validate(Number.isFinite(extraQty) && extraQty >= 1 && extraQty <= 999);
  validate(Number.isSafeInteger(threshold) && threshold >= 0 && threshold <= 100_000_000);
  validate(PROMO_DISCOUNTS.includes(item.discountType as PromotionDiscountType));
  const value = Number(item.value);
  validate(Number.isFinite(value) && value >= 0 && value <= 100_000_000);
  if (item.discountType === "percent" || item.discountType === "next_percent") validate(value <= 100);
  validate(item.source === "manual" || item.source === "auto");
  validate(isoOrNull(item.expiresAt));
  const usageLimit = item.usageLimit == null || item.usageLimit === "" ? null : Number(item.usageLimit);
  validate(usageLimit === null || (Number.isSafeInteger(usageLimit) && usageLimit >= 1 && usageLimit <= 1_000_000));
  validate(item.autoDay == null || (typeof item.autoDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.autoDay)));
  const promo: Promotion = {
    id: item.id,
    storeId,
    name: item.name.trim(),
    kind,
    active: item.active,
    productId: productId as string | null,
    mode,
    minQty,
    extraQty,
    threshold,
    scope,
    categoryId: categoryId as string | null,
    discountType: item.discountType as PromotionDiscountType,
    value,
    source: item.source,
    expiresAt: item.expiresAt == null || item.expiresAt === "" ? null : String(item.expiresAt),
    usageLimit,
    usageCount: 0,
    autoDay: item.autoDay == null ? null : String(item.autoDay),
  };
  return promotionToRow(promo);
}

function couponRow(item: Record<string, unknown>, storeId: string, now: string): Record<string, unknown> {
  validate(validIdentifier(item.id));
  validate(validIdentifier(item.customerId));
  validate(typeof item.name === "string" && item.name.trim().length >= 1 && item.name.length <= 200);
  validate(COUPON_TYPES.includes(item.type as CouponType));
  const productId = item.productId == null || item.productId === "" ? null : item.productId;
  validate(productId === null || validIdentifier(productId));
  const type = item.type as CouponType;
  validate(!couponNeedsProduct(type) || productId !== null);
  const value = Number(item.value);
  validate(Number.isFinite(value) && value >= 0 && value <= 100_000_000);
  if (type === "percent") validate(value <= 100);
  const minQty = item.minQty == null ? 1 : Number(item.minQty);
  const extraQty = item.extraQty == null ? 1 : Number(item.extraQty);
  validate(Number.isFinite(minQty) && minQty >= 1 && minQty <= 999);
  validate(Number.isFinite(extraQty) && extraQty >= 1 && extraQty <= 999);
  validate(item.status === "active" || item.status === "cancelled");
  validate(isoOrNull(item.expiresAt));
  validate(item.source === "manual" || item.source === "auto");
  validate(item.autoDay == null || (typeof item.autoDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.autoDay)));
  const createdAt = typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt)) ? item.createdAt : now;
  const coupon: Coupon = {
    id: item.id,
    storeId,
    customerId: item.customerId,
    name: item.name.trim(),
    type,
    value,
    productId: productId as string | null,
    minQty,
    extraQty,
    status: item.status,
    createdAt,
    expiresAt: item.expiresAt == null || item.expiresAt === "" ? null : String(item.expiresAt),
    usedAt: null,
    usedReceiptId: null,
    source: item.source,
    autoDay: item.autoDay == null ? null : String(item.autoDay),
  };
  return couponToRow(coupon);
}

type DbRow = Record<string, unknown>;
type PromotionsData = { promotions: DbRow[]; coupons: DbRow[]; settings: Record<string, DbRow> };
async function loadData(token: string): Promise<PromotionsData | null> {
  return rpc<PromotionsData | null>("kasa_pin_promotions_read", { p_token: token });
}

export async function POST(req: NextRequest) {
  if (!useOnePin) return reply({ error: "Tryb PIN wyłączony." }, 404);
  if (!requestAllowed(req)) return reply({ error: "Niedozwolone źródło żądania." }, 403);
  const token = sessionHash(req);
  if (!token) return reply({ error: "Zaloguj się PIN-em." }, 401);
  try {
    const work = await rpc<WorkSnapshot | null>("kasa_pin_work_read", { p_token: token });
    if (!work || !["owner", "manager"].includes(work.role) || (work.role === "manager" && !(await workFromSnapshot(token, work).status()).maySell))
      return reply({ error: "Brak dostępu do promocji i kuponów." }, 403);
    const source = await req.text();
    if (source.length > 400000) return reply({ error: "Za duże żądanie." }, 413);
    const input = JSON.parse(source) as Record<string, unknown>;
    const action = String(input?.action ?? "");
    const data = await loadData(token);
    if (!data) return reply({ error: "Brak dostępu do promocji i kuponów." }, 403);
    const now = new Date().toISOString();

    if (action === "list") {
      return reply({
        promotions: data.promotions.map((row) => promotionFromRow(row)),
        coupons: data.coupons.map((row) => couponFromRow(row)),
        settings: {
          [AUTO_PROMO_SETTINGS_KEY]: data.settings?.[AUTO_PROMO_SETTINGS_KEY] ?? null,
          [COUPON_SETTINGS_KEY]: data.settings?.[COUPON_SETTINGS_KEY] ?? null,
        },
      });
    }

    if (action === "promotion-save" || action === "promotion-delete") {
      const item = (action === "promotion-save" ? input.promotion : { id: input.id }) as Record<string, unknown>;
      validate(item && typeof item === "object" && validIdentifier(item.id));
      const current = data.promotions.find((row) => row.id === item.id) ?? null;
      const isAuto = action === "promotion-save" && item.source === "auto";
      if ((current && current.source === "auto") || isAuto) {
        if (work.role !== "owner") return reply({ error: "Promocje systemowe może zmieniać tylko właściciel." }, 403);
      }
      const rows = action === "promotion-save" ? promotionRow(item, work.store) : null;
      if (rows) {
        const catalog = await rpc<{ products: DbRow[]; categories: DbRow[] } | null>("kasa_pin_catalog_read", { p_token: token });
        if (!catalog) return reply({ error: "Brak dostępu do katalogu sklepu." }, 403);
        validate(rows.product_id == null || catalog.products.some((p) => p.id === rows.product_id), "Wybrany produkt nie należy do sklepu.");
        validate(rows.category_id == null || catalog.categories.some((c) => c.id === rows.category_id), "Wybrana kategoria nie należy do sklepu.");
      }
      const result = await rpc<string>("kasa_pin_promotion_write", { p_token: token, p_work: work, p_id: item.id, p_before: current, p_data: rows });
      if (result === "conflict") return reply({ error: "Promocja, stan pracy lub sklep się zmieniły. Odśwież i spróbuj ponownie." }, 409);
      if (result !== "ok") return reply({ error: "Brak uprawnień lub nieprawidłowe dane promocji." }, 403);
      const next = await loadData(token);
      const saved = rows ? next?.promotions.find((row) => row.id === item.id) : null;
      return reply({ ok: true, promotion: saved ? promotionFromRow(saved) : null });
    }

    if (action === "coupon-save" || action === "coupons-save" || action === "coupon-delete") {
      if (work.role !== "owner") return reply({ error: "Kupony może zmieniać tylko właściciel." }, 403);
      if (action === "coupon-delete") {
        validate(validIdentifier(input.id));
        const current = data.coupons.find((row) => row.id === input.id) ?? null;
        const result = await rpc<string>("kasa_pin_coupon_write", { p_token: token, p_work: work, p_id: input.id, p_before: current, p_data: null });
        if (result === "conflict") return reply({ error: "Kupon lub sklep się zmienił. Odśwież listę." }, 409);
        if (result !== "ok") return reply({ error: "Brak uprawnień do usunięcia kuponu." }, 403);
        return reply({ ok: true });
      }
      const list = action === "coupons-save" ? input.coupons : [input.coupon];
      validate(Array.isArray(list) && list.length >= 1 && list.length <= 100);
      const catalog = await rpc<{ products: DbRow[]; categories: DbRow[] } | null>("kasa_pin_catalog_read", { p_token: token });
      const customers = await rpc<DbRow[]>("kasa_pin_customers", { p_token: token });
      if (!catalog || !customers) return reply({ error: "Brak dostępu do danych sklepu." }, 403);
      const rows = list.map((raw) => {
        const item = raw as Record<string, unknown>;
        const row = couponRow(item, work.store, now);
        validate(customers.some((c) => c.id === row.customer_id), "Wybrany klient nie należy do sklepu.");
        validate(row.product_id == null || catalog.products.some((p) => p.id === row.product_id), "Wybrany produkt nie należy do sklepu.");
        return row;
      });
      const savedIds: string[] = [];
      for (const row of rows) {
        const current = data.coupons.find((x) => x.id === row.id) ?? null;
        const result = await rpc<string>("kasa_pin_coupon_write", { p_token: token, p_work: work, p_id: String(row.id), p_before: current, p_data: row });
        if (result === "conflict") return reply({ error: "Kupon, stan pracy lub sklep się zmieniły. Odśwież listę." }, 409);
        if (result !== "ok") return reply({ error: "Brak uprawnień lub nieprawidłowe dane kuponu." }, 403);
        savedIds.push(String(row.id));
      }
      const next = await loadData(token);
      const saved = (next?.coupons ?? []).filter((row) => savedIds.includes(String(row.id))).map((row) => couponFromRow(row));
      return reply({ ok: true, coupons: saved });
    }

    if (action === "setting-save") {
      if (work.role !== "owner") return reply({ error: "Ustawienia automatu może zmieniać tylko właściciel." }, 403);
      const key = String(input.key ?? "");
      validate(key === AUTO_PROMO_SETTINGS_KEY || key === COUPON_SETTINGS_KEY, "Nieznane ustawienie.");
      const value = key === AUTO_PROMO_SETTINGS_KEY ? normalizeAutoPromoSettings(input.value) : normalizeCouponSettings(input.value);
      validate(JSON.stringify(value).length <= 20000, "Za duże ustawienia.");
      const current = data.settings?.[key] ?? null;
      const result = await rpc<string>("kasa_pin_setting_write", { p_token: token, p_work: work, p_key: key, p_before: current, p_data: value });
      if (result === "conflict") return reply({ error: "Ustawienia, stan pracy lub sklep się zmieniły. Odśwież panel." }, 409);
      if (result !== "ok") return reply({ error: "Brak uprawnień do zapisu ustawień." }, 403);
      return reply({ ok: true, value: value as AutoPromoSettings | CouponSettings });
    }

    return reply({ error: "Nieznana akcja." }, 400);
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Nie udało się zapisać promocji lub kuponu." }, 400);
  }
}
