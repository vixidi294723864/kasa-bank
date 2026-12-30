// Promocje sklepu: liczenie rabatu promocji produktowej, opisy, kategoria „Przeceny”.
// Czyste funkcje – łatwe do testowania. Łączenie promocji opisuje computeTotals w cart.ts.
import { fmtPln } from "./money";
import type { Category, Product, Promotion } from "./types";

/** Czy promocja wygasła (minął termin). Brak terminu = nigdy nie wygasa. */
export function promoExpired(p: Pick<Promotion, "expiresAt">, now: number = Date.now()): boolean {
  if (!p.expiresAt) return false;
  const t = Date.parse(p.expiresAt);
  return Number.isFinite(t) && t <= now;
}

/** Czy promocja wykorzystała limit użyć. Brak limitu = bez limitu. */
export function promoExhausted(p: Pick<Promotion, "usageLimit" | "usageCount">): boolean {
  const limit = Math.max(0, Math.floor(Number(p.usageLimit ?? 0) || 0));
  if (limit <= 0) return false;
  return Math.max(0, Number(p.usageCount ?? 0) || 0) >= limit;
}

/** Czy promocja działa teraz: włączona, nie wygasła i nie wyczerpała limitu użyć. */
export function isPromoUsable(p: Promotion, now: number = Date.now()): boolean {
  return p.active && !promoExpired(p, now) && !promoExhausted(p);
}

export type PromoStatus = "active" | "off" | "expired" | "exhausted";

/** Stan promocji do panelu (z uwzględnieniem terminu i limitu użyć). */
export function promoStatus(p: Promotion, now: number = Date.now()): PromoStatus {
  if (promoExpired(p, now)) return "expired";
  if (promoExhausted(p)) return "exhausted";
  if (!p.active) return "off";
  return "active";
}

/**
 * Liczby promocji „kup N + M”: N = sztuki w pełnej cenie, M = dodatkowe sztuki objęte promocją.
 * Stare promocje 2+1 nie mają extraQty, więc M = 1.
 */
export function nextGroup(p: Pick<Promotion, "minQty" | "extraQty">): { n: number; m: number; group: number } {
  const n = Math.max(1, Math.floor(Number(p.minQty ?? 2) || 2));
  const m = Math.max(1, Math.floor(Number(p.extraQty ?? 1) || 1));
  return { n, m, group: n + m };
}

/** Rabat promocji artykułowej dla jednej pozycji koszyka (grosze). */
export function productPromoDiscount(
  p: Promotion,
  line: { unitPrice: number; qty: number; byWeight: boolean },
  base: number,
): number {
  if (!p.active || p.kind !== "product") return 0;
  if (base <= 0 || line.qty <= 0) return 0;
  // „Kup N + M”: pełne grupy po N+M sztuk, rabat na każdej z M dodatkowych (najtańszych) sztuk.
  if (p.discountType.startsWith("next_")) {
    if (line.byWeight) return 0;
    const { m, group } = nextGroup(p);
    const groups = Math.floor((line.qty + 1e-9) / group);
    if (groups < 1) return 0;
    const unit = line.unitPrice;
    const v = Math.max(0, Number(p.value) || 0);
    let saving = 0;
    if (p.discountType === "next_free") saving = unit;
    else if (p.discountType === "next_penny") saving = Math.max(0, unit - 1);
    else if (p.discountType === "next_percent") saving = Math.round((unit * Math.min(100, v)) / 100);
    else if (p.discountType === "next_price") saving = Math.max(0, unit - Math.round(v));
    else saving = Math.min(unit, Math.round(v));
    if (saving <= 0) return 0;
    return Math.min(base, Math.round(saving * m * groups));
  }
  const minQty = Math.max(1, Number(p.minQty ?? 1) || 1);
  if (p.mode === "quantity" && line.qty + 1e-9 < minQty) return 0;
  const v = Math.max(0, Number(p.value) || 0);
  // Kupon na jedną sztukę (produkt za darmo / 1 grosz / 1 zł): rabat liczy się tylko od jednej sztuki.
  if (p.firstUnitOnly) {
    const unitBase = Math.min(base, line.unitPrice);
    if (p.discountType === "percent") return Math.min(base, Math.round((unitBase * Math.min(100, v)) / 100));
    if (p.discountType === "amount_per_unit") return Math.min(base, unitBase, Math.max(0, Math.round(v)));
    return 0;
  }
  if (p.discountType === "percent") {
    return Math.min(base, Math.round((base * Math.min(100, v)) / 100));
  }
  if (p.discountType === "amount_per_unit") {
    return Math.min(base, Math.max(0, Math.round(v * line.qty)));
  }
  if (p.discountType === "bundle_price") {
    if (line.byWeight) return 0;
    const groups = Math.floor((line.qty + 1e-9) / minQty);
    if (groups < 1) return 0;
    const saving = minQty * line.unitPrice - v;
    if (saving <= 0) return 0;
    return Math.min(base, Math.round(saving * groups));
  }
  return 0;
}

/** Krótki opis promocji do listy w panelu i podglądu koszyka. */
export function promoDescription(p: Promotion, products: Product[], categories: Category[]): string {
  const productName = (id?: string | null) => products.find((x) => x.id === id)?.name ?? "wybrany produkt";
  const categoryName = (id?: string | null) => categories.find((x) => x.id === id)?.name ?? "wybrana kategoria";
  const valueText = (() => {
    if (p.discountType === "percent") return `${Math.max(0, Math.min(100, p.value))}% taniej`;
    if (p.discountType === "amount") return `${fmtPln(Math.max(0, p.value))} rabatu`;
    if (p.discountType === "amount_per_unit") return `${fmtPln(Math.max(0, p.value))} taniej na sztuce`;
    return `${Math.max(1, p.minQty ?? 1)} szt. za ${fmtPln(Math.max(0, p.value))}`;
  })();
  const scopeText = (() => {
    if (p.kind === "loyalty") {
      if (p.scope === "product") return `na produkt: ${productName(p.productId)}`;
      if (p.scope === "category") return `na kategorię: ${categoryName(p.categoryId)}`;
      return "na cały koszyk";
    }
    if (p.scope === "category") return `tylko kategoria: ${categoryName(p.categoryId)}`;
    if (p.scope === "category_except") return `wszystkie artykuły oprócz kategorii: ${categoryName(p.categoryId)}`;
    return "na wszystkie artykuły";
  })();

  if (p.kind === "product") {
    if (p.discountType.startsWith("next_")) {
      const { n, m } = nextGroup(p);
      const extra =
        p.discountType === "next_free"
          ? "gratis"
          : p.discountType === "next_penny"
            ? "za 1 grosz"
            : p.discountType === "next_percent"
              ? `taniej o ${Math.min(100, Math.max(0, p.value))}%`
              : p.discountType === "next_price"
                ? `za ${fmtPln(Math.max(0, p.value))}`
                : `taniej o ${fmtPln(Math.max(0, p.value))}`;
      return m === 1
        ? `${productName(p.productId)}: kup ${n}, kolejna ${extra}`
        : `${productName(p.productId)}: kup ${n}, kolejne ${m} ${extra}`;
    }
    const when = p.mode === "quantity" ? `od ${Math.max(1, p.minQty ?? 1)} szt.` : "zawsze";
    return `${productName(p.productId)}: ${when}, ${valueText}`;
  }
  if (p.kind === "cart") {
    return `Od ${fmtPln(Math.max(0, p.threshold ?? 0))} zakupów, ${scopeText}: ${valueText}`;
  }
  return `Z kartą, ${scopeText}: ${valueText}`;
}

/** Krótka plakietka promocji na kafelku produktu. */
export function tilePromo(
  product: Product,
  promotions: Promotion[],
  qty: number,
): { badge: string; oldPrice?: number; newPrice?: number } | null {
  const active = promotions.filter((p) => isPromoUsable(p));
  const own = active.filter((p) => p.kind === "product" && p.productId === product.id);
  let best: { badge: string; newPrice?: number } | null = null;

  for (const p of own) {
    let short: string;
    let when = "";
    let applicable = true;
    let newPrice: number | undefined;
    if (p.discountType.startsWith("next_")) {
      const { n, m, group } = nextGroup(p);
      const v = Math.max(0, Number(p.value) || 0);
      const extra =
        p.discountType === "next_free"
          ? 0
          : p.discountType === "next_penny"
            ? 1
            : p.discountType === "next_percent"
              ? Math.round((product.price * (100 - Math.min(100, v))) / 100)
              : p.discountType === "next_price"
                ? Math.round(v)
                : Math.max(0, product.price - Math.round(v));
      const plus = `${n}+${m}`;
      short =
        p.discountType === "next_free"
          ? `${plus} gratis`
          : p.discountType === "next_penny"
            ? `${plus} za 1 gr`
            : p.discountType === "next_percent"
              ? `${plus} −${Math.min(100, v)}%`
              : p.discountType === "next_price"
                ? `${plus} za ${fmtPln(v)}`
                : `${plus} −${fmtPln(v)}`;
      applicable = !product.byWeight && qty + 1e-9 >= group;
      if (applicable && extra < product.price) newPrice = Math.round((n * product.price + m * extra) / group);
    } else {
      short = (() => {
        if (p.discountType === "percent") return `−${Math.max(0, Math.min(100, p.value))}%`;
        if (p.discountType === "amount_per_unit") return `−${fmtPln(p.value)}/szt.`;
        return `${Math.max(1, p.minQty ?? 1)} za ${fmtPln(p.value)}`;
      })();
      when = p.mode === "quantity" && p.discountType !== "bundle_price" ? ` od ${Math.max(1, p.minQty ?? 1)} szt.` : "";
      applicable = !(p.mode === "quantity") || qty + 1e-9 >= Math.max(1, p.minQty ?? 1);
      if (applicable) {
        if (p.discountType === "percent") newPrice = Math.round((product.price * (100 - Math.min(100, Math.max(0, p.value)))) / 100);
        else if (p.discountType === "amount_per_unit") newPrice = Math.max(0, product.price - Math.max(0, Math.round(p.value)));
        else if (p.discountType === "bundle_price" && !product.byWeight) {
          const n = Math.max(1, p.minQty ?? 1);
          const perUnit = p.value / n;
          if (perUnit < product.price) newPrice = Math.round(perUnit);
        }
      }
    }
    const candidate = { badge: `${short}${when}`, newPrice };
    // Wybieramy najlepszą (najniższa cena jednostkowa), a bez ceny – pierwszą.
    if (!best) best = candidate;
    else if (candidate.newPrice !== undefined && (best.newPrice === undefined || candidate.newPrice < best.newPrice)) best = candidate;
  }

  if (best) {
    if (best.newPrice !== undefined && best.newPrice < product.price) {
      return { badge: best.badge, oldPrice: product.price, newPrice: best.newPrice };
    }
    return { badge: best.badge };
  }

  // Promocja z kartą lojalnościową obejmująca ten produkt.
  const loyalty = active.filter((p) => p.kind === "loyalty" && loyaltyCovers(p, product));
  if (loyalty.length === 0) return null;
  const pct = loyalty.filter((p) => p.discountType === "percent").reduce((s, p) => s + Math.max(0, p.value), 0);
  if (pct > 0) {
    const rate = Math.min(100, pct);
    const newPrice = Math.round((product.price * (100 - rate)) / 100);
    return { badge: `z kartą −${rate}%`, oldPrice: product.price, newPrice };
  }
  const amount = loyalty.filter((p) => p.discountType === "amount").reduce((s, p) => s + Math.max(0, p.value), 0);
  return { badge: amount > 0 ? `z kartą −${fmtPln(amount)}` : "z kartą" };
}

/** Czy promocja z kartą obejmuje dany produkt. */
export function loyaltyCovers(p: Promotion, product: Pick<Product, "id" | "categoryId">): boolean {
  if (p.kind !== "loyalty") return false;
  if (p.scope === "product") return p.productId === product.id;
  if (p.scope === "category") return Boolean(p.categoryId) && p.categoryId === product.categoryId;
  return p.scope === "all" || !p.scope;
}

/** Zbiór identyfikatorów produktów aktualnie przecenionych (kategoria „Przeceny”). */
export function productsWithPromo(products: Product[], promotions: Promotion[]): Set<string> {
  const ids = new Set<string>();
  const active = promotions.filter((p) => isPromoUsable(p));
  const ownProductIds = new Set(active.filter((p) => p.kind === "product" && p.productId).map((p) => p.productId as string));
  for (const id of ownProductIds) ids.add(id);
  for (const p of active) {
    if (p.kind !== "loyalty") continue;
    for (const product of products) {
      if (product.id === (p.productId ?? "") || (p.scope && loyaltyCovers(p, product))) ids.add(product.id);
    }
  }
  return ids;
}

/** Etykieta rodzaju promocji (do plakietek). */
export function promoKindShort(kind: Promotion["kind"]): string {
  if (kind === "product") return "Artykuł";
  if (kind === "cart") return "Zakupy";
  return "Karta";
}
