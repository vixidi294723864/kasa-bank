import { describe, expect, it } from "vitest";
import { approvalsCoverCart, cartDigest, normalizeScope, requiredScopes, scopeKey, type CartSnapshot } from "@/lib/discount-approval";

const base: CartSnapshot = {
  lines: [{ productId: "p1", qty: 2 }],
  customerId: null,
  applied: [{ key: "cus_1", name: "Rabat 10%", type: "percent", value: 10 }],
  promoOff: ["promo1"],
};

describe("zgoda na wyjątkowy rabat", () => {
  it("przyjmuje poprawny zakres rabatu i wyłączenia promocji, odrzuca błędny", () => {
    expect(normalizeScope({ kind: "custom", type: "percent", value: 10 })).toEqual({ kind: "custom", type: "percent", value: 10 });
    expect(normalizeScope({ kind: "custom", type: "percent", value: 101 })).toBeNull();
    expect(normalizeScope({ kind: "custom", type: "amount", value: 0 })).toBeNull();
    expect(normalizeScope({ kind: "promo_off", promotionIds: ["promo1"] })).toEqual({ kind: "promo_off", promotionIds: ["promo1"] });
    expect(normalizeScope({ kind: "free_for_all" })).toBeNull();
  });

  it("standardowy koszyk bez wyjątków nie wymaga zgody", () => {
    const standard: CartSnapshot = { lines: [{ productId: "p1", qty: 1 }], customerId: null, applied: [], promoOff: [] };
    expect(requiredScopes(standard)).toEqual([]);
    expect(approvalsCoverCart(standard, [])).toBe(true);
  });

  it("zgoda pasująca do zakresu i koszyka pozwala na wyjątek", () => {
    const digest = cartDigest(base);
    const approvals = requiredScopes(base).map((scope) => ({ scope, cartDigest: digest }));
    expect(approvals).toHaveLength(2);
    expect(approvalsCoverCart(base, approvals)).toBe(true);
  });

  it("zmiana koszyka unieważnia zgodę", () => {
    const digest = cartDigest(base);
    const approvals = requiredScopes(base).map((scope) => ({ scope, cartDigest: digest }));
    const changed = { ...base, lines: [{ productId: "p1", qty: 3 }] };
    expect(cartDigest(changed)).not.toBe(digest);
    expect(approvalsCoverCart(changed, approvals)).toBe(false);
  });

  it("zmiana rabatu lub wyłączonej promocji unieważnia zgodę", () => {
    const digest = cartDigest(base);
    const approvals = requiredScopes(base).map((scope) => ({ scope, cartDigest: digest }));
    const changedValue = { ...base, applied: [{ ...base.applied[0], value: 20 }] };
    expect(approvalsCoverCart(changedValue, approvals)).toBe(false);
    const changedPromo = { ...base, promoOff: ["promo1", "promo2"] };
    expect(approvalsCoverCart(changedPromo, approvals)).toBe(false);
  });

  it("brak zgody dla jednego z wyjątków odrzuca koszyk; kolejność promocji bez znaczenia", () => {
    const digest = cartDigest(base);
    const onlyCustom = [{ scope: { kind: "custom" as const, type: "percent" as const, value: 10 }, cartDigest: digest }];
    expect(approvalsCoverCart(base, onlyCustom)).toBe(false);
    const multi: CartSnapshot = { ...base, promoOff: ["b", "a"] };
    const scope = normalizeScope({ kind: "promo_off", promotionIds: ["a", "b"] })!;
    expect(scopeKey(scope)).toBe(JSON.stringify({ kind: "promo_off", promotionIds: ["a", "b"] }));
    expect(cartDigest(multi)).toBe(cartDigest({ ...base, promoOff: ["a", "b"] }));
  });
});
