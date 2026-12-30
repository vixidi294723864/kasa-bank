// Kupony lojalnościowe: statusy, opis, zamiana kuponu na promocję (wspólna logika rabatów).
import { fmtPln } from "./money";
import type { Coupon, CouponEffectiveStatus, CouponType, Product, Promotion } from "./types";

export const COUPON_TYPE_LABEL: Record<CouponType, string> = {
  percent: "Procent taniej",
  amount: "Kwota taniej",
  bundle_price: "Stała cena (N szt.)",
  next_free: "Kup N + M gratis",
  free_product: "Produkt za darmo",
  penny_product: "Produkt za 1 grosz",
  zloty_product: "Produkt za 1 zł",
};

export const COUPON_TYPES: CouponType[] = [
  "percent",
  "amount",
  "bundle_price",
  "next_free",
  "free_product",
  "penny_product",
  "zloty_product",
];

/** Rodzaje kuponów, które wymagają wskazania produktu. */
export function couponNeedsProduct(type: CouponType): boolean {
  return type !== "percent" && type !== "amount";
}

/** Status kuponu w danej chwili (kupon aktywny po terminie jest „wygasły”). */
export function couponEffectiveStatus(c: Pick<Coupon, "status" | "expiresAt">, now: number = Date.now()): CouponEffectiveStatus {
  if (c.status === "used") return "used";
  if (c.status === "cancelled") return "cancelled";
  if (c.expiresAt) {
    const t = Date.parse(c.expiresAt);
    if (Number.isFinite(t) && t <= now) return "expired";
  }
  return "active";
}

/** Czy kupon można teraz wykorzystać. */
export function couponIsActive(c: Pick<Coupon, "status" | "expiresAt">, now: number = Date.now()): boolean {
  return couponEffectiveStatus(c, now) === "active";
}

/** Aktywne kupony klienta. */
export function activeCouponsFor(coupons: Coupon[], customerId: string | null | undefined, now: number = Date.now()): Coupon[] {
  if (!customerId) return [];
  return coupons
    .filter((c) => c.customerId === customerId && couponIsActive(c, now))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const productName = (products: Product[], id?: string | null) => products.find((p) => p.id === id)?.name ?? "wybrany produkt";

/** Krótki opis kuponu po polsku. */
export function couponDescription(c: Coupon, products: Product[]): string {
  const name = productName(products, c.productId);
  const v = Math.max(0, Number(c.value) || 0);
  if (c.type === "percent") {
    const pct = Math.min(100, v);
    return c.productId ? `${name}: −${pct}%` : `−${pct}% na cały koszyk`;
  }
  if (c.type === "amount") return `${fmtPln(v)} rabatu na cały koszyk`;
  if (c.type === "bundle_price") {
    const n = Math.max(1, Math.floor(Number(c.minQty ?? 2) || 2));
    return `${name}: ${n} szt. za ${fmtPln(v)}`;
  }
  if (c.type === "next_free") {
    const n = Math.max(1, Math.floor(Number(c.minQty ?? 2) || 2));
    const m = Math.max(1, Math.floor(Number(c.extraQty ?? 1) || 1));
    return `${name}: kup ${n}, kolejne ${m} gratis`;
  }
  if (c.type === "free_product") return `${name} za darmo`;
  if (c.type === "penny_product") return `${name} za 1 grosz`;
  return `${name} za 1 zł`;
}

/** Proponowana nazwa kuponu (widoczna dla klienta i kasjera). */
export function couponName(
  type: CouponType,
  value: number,
  product: Product | null,
  minQty?: number,
  extraQty?: number,
): string {
  const name = product?.name ?? "wybrany produkt";
  const v = Math.max(0, Number(value) || 0);
  if (type === "percent") return product ? `Kupon: ${name} −${Math.min(100, v)}%` : `Kupon: −${Math.min(100, v)}% na cały koszyk`;
  if (type === "amount") return `Kupon: ${fmtPln(v)} rabatu na cały koszyk`;
  if (type === "bundle_price") return `Kupon: ${name} ${Math.max(1, Math.floor(Number(minQty ?? 2) || 2))} szt. za ${fmtPln(v)}`;
  if (type === "next_free") {
    return `Kupon: ${name} kup ${Math.max(1, Math.floor(Number(minQty ?? 2) || 2))}, kolejne ${Math.max(1, Math.floor(Number(extraQty ?? 1) || 1))} gratis`;
  }
  if (type === "free_product") return `Kupon: ${name} za darmo`;
  if (type === "penny_product") return `Kupon: ${name} za 1 grosz`;
  return `Kupon: ${name} za 1 zł`;
}

/** Czy kupon można w ogóle zastosować do podanych produktów (produkt istnieje). */
export function couponProductAvailable(c: Coupon, products: Product[]): boolean {
  if (!couponNeedsProduct(c.type)) return true;
  return products.some((p) => p.id === c.productId && (!products.find((x) => x.id === p.id)?.byWeight || c.type === "percent"));
}

/**
 * Zamienia kupon na promocję, żeby liczył się wspólną logiką koszyka (te same zasady łączenia,
 * rabat nigdy nie przekracza wartości pozycji). Identyfikator promocji = identyfikator kuponu.
 */
export function couponToPromotion(c: Coupon, products: Product[]): Promotion {
  const base: Promotion = {
    id: c.id,
    storeId: c.storeId,
    name: c.name,
    kind: "product",
    active: true,
    discountType: "percent",
    value: 0,
  };
  const v = Math.max(0, Number(c.value) || 0);
  const product = c.productId ? products.find((p) => p.id === c.productId) ?? null : null;

  if (c.type === "percent") {
    if (c.productId) {
      return { ...base, kind: "product", productId: c.productId, mode: "always", minQty: 1, discountType: "percent", value: Math.min(100, v) };
    }
    // Kupon na cały koszyk = promocja na zakupy z progiem 0 zł (działa bez względu na to, czy karta jest podpięta).
    return { ...base, kind: "cart", scope: "all", threshold: 0, discountType: "percent", value: Math.min(100, v) };
  }
  if (c.type === "amount") {
    return { ...base, kind: "cart", scope: "all", threshold: 0, discountType: "amount", value: Math.round(v) };
  }
  if (c.type === "bundle_price") {
    return {
      ...base,
      kind: "product",
      productId: c.productId,
      mode: "quantity",
      minQty: Math.max(1, Math.floor(Number(c.minQty ?? 2) || 2)),
      discountType: "bundle_price",
      value: Math.round(v),
    };
  }
  if (c.type === "next_free") {
    return {
      ...base,
      kind: "product",
      productId: c.productId,
      mode: "quantity",
      minQty: Math.max(1, Math.floor(Number(c.minQty ?? 2) || 2)),
      extraQty: Math.max(1, Math.floor(Number(c.extraQty ?? 1) || 1)),
      discountType: "next_free",
      value: 0,
    };
  }
  // free_product / penny_product / zloty_product – rabat na 1 sztukę wskazanego produktu.
  if (!product) return { ...base, kind: "product", productId: c.productId ?? "", discountType: "percent", value: 0 };
  if (c.type === "free_product") {
    return { ...base, kind: "product", productId: product.id, mode: "always", minQty: 1, discountType: "percent", value: 100, firstUnitOnly: true };
  }
  if (c.type === "penny_product") {
    return {
      ...base,
      kind: "product",
      productId: product.id,
      mode: "always",
      minQty: 1,
      discountType: "amount_per_unit",
      value: Math.max(0, product.price - 1),
      firstUnitOnly: true,
    };
  }
  return {
    ...base,
    kind: "product",
    productId: product.id,
    mode: "always",
    minQty: 1,
    discountType: "amount_per_unit",
    value: Math.max(0, product.price - 100),
    firstUnitOnly: true,
  };
}
