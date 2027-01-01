// Wspólna logika zgody na wyjątkowy rabat lub wyłączenie promocji na paragon.
// Czytelna walidacja zakresu i skrót koszyka – bez zależności od przeglądarki.
import { createHash } from "node:crypto";

export type DiscountScope =
  | { kind: "custom"; type: "percent" | "amount"; value: number }
  | { kind: "promo_off"; promotionIds: string[] };

const idPattern = /^[a-zA-Z0-9_:-]{1,100}$/;

export function normalizeScope(input: unknown): DiscountScope | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (raw.kind === "custom") {
    const type = raw.type;
    const value = raw.value;
    if (type !== "percent" && type !== "amount") return null;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > 100_000_000) return null;
    if (type === "percent" && value > 100) return null;
    return { kind: "custom", type, value };
  }
  if (raw.kind === "promo_off") {
    if (!Array.isArray(raw.promotionIds) || raw.promotionIds.length < 1 || raw.promotionIds.length > 20) return null;
    if (!raw.promotionIds.every((id) => typeof id === "string" && idPattern.test(id))) return null;
    if (new Set(raw.promotionIds).size !== raw.promotionIds.length) return null;
    return { kind: "promo_off", promotionIds: [...raw.promotionIds].sort() };
  }
  return null;
}

export type CartSnapshot = {
  lines: { productId: string; qty: number }[];
  customerId: string | null;
  applied: { key: string; name: string; type: string; value: number }[];
  promoOff: string[];
};

/** Stały skrót koszyka, klienta, rabatów i wyłączonych promocji. Zmiana któregokolwiek unieważnia zgodę. */
export function cartDigest(cart: CartSnapshot): string {
  const canonical = JSON.stringify({
    lines: cart.lines.map((l) => [l.productId, l.qty]),
    customerId: cart.customerId,
    applied: cart.applied.map((a) => [a.key, a.name, a.type, a.value]),
    promoOff: [...cart.promoOff].sort(),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function scopeKey(scope: DiscountScope): string {
  return JSON.stringify(scope);
}

/**
 * Wyjątki w koszyku, które wymagają zgody: rabaty niestandardowe (klucz "cus_")
 * i wyłączone promocje jako jeden zakres. Zwraca listę zakresów do sprawdzenia.
 */
export function requiredScopes(cart: CartSnapshot): DiscountScope[] {
  const scopes: DiscountScope[] = [];
  for (const a of cart.applied) {
    if (!a.key.startsWith("cus_")) continue;
    const normalized = normalizeScope({ kind: "custom", type: a.type, value: a.value });
    if (!normalized) continue;
    scopes.push(normalized);
  }
  if (cart.promoOff.length > 0) {
    const normalized = normalizeScope({ kind: "promo_off", promotionIds: [...cart.promoOff].sort() });
    if (normalized) scopes.push(normalized);
  }
  return scopes;
}

/** Czy każdy wymagany wyjątek ma zgodę związana z aktualnym koszykiem i zakresem. */
export function approvalsCoverCart(
  cart: CartSnapshot,
  approvals: { scope: DiscountScope; cartDigest: string }[],
): boolean {
  const digest = cartDigest(cart);
  return requiredScopes(cart).every((scope) =>
    approvals.some((a) => a.cartDigest === digest && scopeKey(a.scope) === scopeKey(scope)),
  );
}
