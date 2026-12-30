// Logika koszyka, rabatów, VAT i zwrotów. Same czyste funkcje – łatwe do testowania.
import type {
  AppliedDiscount,
  Discount,
  Product,
  Promotion,
  PromotionKind,
  Receipt,
  ReceiptItem,
  VatRate,
  VatSummaryRow,
} from "./types";
import { round2 } from "./money";
import { isPromoUsable, productPromoDiscount } from "./promotions";

export interface CartLine {
  productId: string;
  name: string;
  image: string;
  unitPrice: number;
  qty: number;
  byWeight: boolean;
  unit: "szt" | "kg";
  vat: VatRate;
  /** Kategoria produktu – potrzebna do promocji na kategorię. */
  categoryId?: string;
}

export interface PromotionEffect {
  id: string;
  name: string;
  kind: PromotionKind;
  amount: number;
}

export interface ComputedLine {
  line: CartLine;
  total: number;
  discountShare: number;
  paidTotal: number;
  index: number;
}

export interface CartTotals {
  subtotal: number;
  discountTotal: number;
  /** Część rabatu pochodząca z automatycznych promocji (grosze). */
  promotionDiscount: number;
  /** Promocje, które faktycznie naliczyły rabat (do podglądu koszyka i paragonu). */
  appliedPromotions: PromotionEffect[];
  total: number;
  lines: ComputedLine[];
  vat: VatSummaryRow[];
  itemCount: number;
}

/** Dodaje produkt do koszyka (łączy z istniejącą pozycją tego samego produktu). */
export function addToCart(lines: CartLine[], product: Product, qty = 1): CartLine[] {
  if (qty <= 0) return lines;
  const idx = lines.findIndex((l) => l.productId === product.id);
  if (idx >= 0) {
    const next = lines.slice();
    next[idx] = { ...next[idx], qty: roundQty(next[idx].qty + qty) };
    return next;
  }
  return [
    ...lines,
    {
      productId: product.id,
      name: product.name,
      image: product.image,
      unitPrice: product.price,
      qty: roundQty(qty),
      byWeight: product.byWeight,
      unit: product.unit,
      vat: product.vat,
      categoryId: product.categoryId,
    },
  ];
}

export function roundQty(q: number): number {
  return Math.round(q * 1000) / 1000;
}

/** Ustawia ilość pozycji (0 usuwa pozycję). */
export function setLineQty(lines: CartLine[], productId: string, qty: number): CartLine[] {
  if (qty <= 0) return lines.filter((l) => l.productId !== productId);
  return lines.map((l) => (l.productId === productId ? { ...l, qty: roundQty(qty) } : l));
}

export function removeLine(lines: CartLine[], productId: string): CartLine[] {
  return lines.filter((l) => l.productId !== productId);
}

/** Wartość pozycji w groszach. */
export function lineTotal(line: { unitPrice: number; qty: number }): number {
  return Math.round(line.unitPrice * line.qty);
}

/** VAT z kwoty brutto dla danej stawki. */
export function vatFromGross(gross: number, rate: VatRate): number {
  if (rate === "zw" || rate === 0) return 0;
  return Math.round((gross * rate) / (100 + rate));
}

/** Zamienia rabat sklepu (procent lub kwota) na rabat dla danego kontekstu. */
export function discountAmount(d: AppliedDiscount, base: number): number {
  if (base <= 0) return 0;
  if (d.type === "percent") {
    const pct = Math.min(100, Math.max(0, d.value));
    return Math.round((base * pct) / 100);
  }
  return Math.min(base, Math.max(0, Math.round(d.value)));
}

/** Tworzy rabat z definicji sklepu. */
export function appliedFromDiscount(d: Discount): AppliedDiscount {
  return { key: d.id, name: d.name, type: d.type, value: d.value };
}

/** Dzieli kwotę `total` na pozycje proporcjonalnie do `caps` (metoda największej reszty, bez przekroczenia `caps[i]`). */
function distribute(total: number, caps: number[]): number[] {
  const sum = caps.reduce((s, c) => s + Math.max(0, c), 0);
  if (total <= 0 || sum <= 0) return caps.map(() => 0);
  const t = Math.min(total, sum);
  const shares = caps.map((c) => Math.floor((t * Math.max(0, c)) / sum));
  let left = t - shares.reduce((s, x) => s + x, 0);
  const order = caps
    .map((c, i) => ({ i, frac: (t * Math.max(0, c)) / sum - Math.floor((t * Math.max(0, c)) / sum) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  let guard = 0;
  while (left > 0 && guard < order.length * 4 + 8) {
    for (const o of order) {
      if (left <= 0) break;
      if (shares[o.i] < Math.max(0, caps[o.i])) {
        shares[o.i] += 1;
        left -= 1;
      }
    }
    guard++;
  }
  return shares;
}

/** Czy promocja obejmuje daną pozycję koszyka (zakres: wszystko / produkt / kategoria / wszystko oprócz kategorii). */
function scopeCovers(p: Promotion, line: CartLine): boolean {
  if (p.scope === "product") return Boolean(p.productId) && line.productId === p.productId;
  if (p.scope === "category") return Boolean(p.categoryId) && (line.categoryId ?? "") === p.categoryId;
  if (p.scope === "category_except") return !(Boolean(p.categoryId) && (line.categoryId ?? "") === p.categoryId);
  return true;
}

/**
 * Liczy podsumowanie koszyka: wartości pozycji, promocje, rabaty ręczne, VAT.
 *
 * Zasady łączenia promocji:
 *  1. Na pozycji działa najwyżej JEDNA promocja artykułowa – wygrywa największa.
 *     Promocja „kup N + M” (np. 2+1 gratis, 3+3 gratis) liczy pełne grupy po N+M sztuk:
 *     przy 5 szt. w 2+1 gratis jest jedna grupa (2+1) i 2 szt. w normalnej cenie; w 3+3 przy 7 szt. – 6 w grupie i 1 normalna.
 *  2. Potem (gdy klient ma kartę) promocje z kartą: procenty się sumują (maks. 100%)
 *     i liczą od wartości po promocji artykułowej, potem kwoty (kwotowe) są odejmowane.
 *  3. Na końcu promocje na zakupy (próg kwotowy): procenty się sumują (maks. 100%),
 *     kwoty są odejmowane na końcu. Próg liczy się od wartości artykułów objętych promocją
 *     po wcześniejszych promocjach.
 *  4. Rabaty ręczne (kategoria „Rabaty” i rabat niestandardowy) schodzą na końcu, po kolei.
 *  5. Rabat na pozycji nigdy nie przekracza jej wartości.
 */
export function computeTotals(
  lines: CartLine[],
  discounts: AppliedDiscount[] = [],
  promos: Promotion[] = [],
  hasCustomer = false,
  now: number = Date.now(),
): CartTotals {
  const raw = lines.map((line, index) => ({ line, index, total: lineTotal(line) }));
  const subtotal = raw.reduce((s, r) => s + r.total, 0);
  const remaining = raw.map((r) => r.total);
  const promoAmounts = new Map<string, { promo: Promotion; amount: number }>();
  const addPromo = (p: Promotion, amount: number) => {
    if (amount <= 0) return;
    const e = promoAmounts.get(p.id);
    if (e) e.amount += amount;
    else promoAmounts.set(p.id, { promo: p, amount });
  };

  const active = promos.filter((p) => isPromoUsable(p, now));

  /* 1) Promocje artykułowe – jedna (największa) na pozycję. */
  const productPromos = active.filter((p) => p.kind === "product" && p.productId);
  raw.forEach((r, i) => {
    if (remaining[i] <= 0) return;
    let best: Promotion | null = null;
    let bestAmount = 0;
    for (const p of productPromos) {
      if (p.productId !== r.line.productId) continue;
      const amount = productPromoDiscount(p, r.line, r.total);
      if (amount > bestAmount) {
        bestAmount = amount;
        best = p;
      }
    }
    if (best && bestAmount > 0) {
      remaining[i] -= bestAmount;
      addPromo(best, bestAmount);
    }
  });

  /* Wspólne nakładanie grupy promocji (karta albo próg): procenty sumują się, kwoty schodzą po nich. */
  const applyGroup = (group: Promotion[]) => {
    if (group.length === 0) return;
    const pctPromos = group.filter((p) => p.discountType === "percent");
    if (pctPromos.length > 0) {
      raw.forEach((r, i) => {
        const base = remaining[i];
        if (base <= 0) return;
        const applicable = pctPromos.filter((p) => scopeCovers(p, r.line) && Math.max(0, p.value) > 0);
        if (applicable.length === 0) return;
        const rateSum = Math.min(100, applicable.reduce((s, p) => s + Math.max(0, p.value), 0));
        const disc = Math.min(base, Math.round((base * rateSum) / 100));
        if (disc <= 0) return;
        remaining[i] -= disc;
        let left = disc;
        applicable.forEach((p, idx) => {
          const w = Math.max(0, p.value);
          const share = idx === applicable.length - 1 ? left : Math.min(left, Math.round((disc * w) / rateSum));
          addPromo(p, share);
          left -= share;
        });
      });
    }
    for (const p of group.filter((p) => p.discountType !== "percent")) {
      const idxs = raw.map((r, i) => i).filter((i) => remaining[i] > 0 && scopeCovers(p, raw[i].line));
      const eligible = idxs.reduce((s, i) => s + remaining[i], 0);
      if (eligible <= 0) continue;
      const pool = Math.min(eligible, Math.max(0, Math.round(p.value)));
      if (pool <= 0) continue;
      const shares = distribute(pool, idxs.map((i) => remaining[i]));
      idxs.forEach((i, k) => {
        const amount = Math.min(remaining[i], shares[k]);
        remaining[i] -= amount;
        addPromo(p, amount);
      });
    }
  };

  /* 2) Promocje z kartą lojalnościową – tylko gdy karta jest zeskanowana. */
  if (hasCustomer) {
    applyGroup(active.filter((p) => p.kind === "loyalty"));
  }

  /* 3) Promocje na zakupy – najpierw sprawdzamy próg od wartości objętych artykułów. */
  const cartPromos = active.filter((p) => {
    if (p.kind !== "cart") return false;
    const eligible = raw.reduce((s, r, i) => (scopeCovers(p, r.line) ? s + remaining[i] : s), 0);
    return eligible > 0 && eligible >= Math.max(0, p.threshold ?? 0);
  });
  applyGroup(cartPromos);

  const promotionDiscount = subtotal - remaining.reduce((s, x) => s + x, 0);

  /* 4) Rabaty ręczne (kategoria „Rabaty”, rabat niestandardowy) – po promocjach, po kolei. */
  const remainingTotal = remaining.reduce((s, x) => s + x, 0);
  let legacyTotal = 0;
  let rem = remainingTotal;
  for (const d of discounts) {
    const amount = discountAmount(d, rem);
    legacyTotal += amount;
    rem -= amount;
  }
  legacyTotal = Math.min(legacyTotal, remainingTotal);
  const legacyShares = distribute(legacyTotal, remaining);

  const computed: ComputedLine[] = raw.map((r, i) => {
    const paidTotal = remaining[i] - legacyShares[i];
    return {
      line: r.line,
      index: r.index,
      total: r.total,
      discountShare: r.total - paidTotal,
      paidTotal,
    };
  });
  const total = computed.reduce((s, c) => s + c.paidTotal, 0);
  const discountTotal = subtotal - total;

  // VAT w rozbiciu na stawki (liczony od kwot brutto po rabacie).
  const byRate = new Map<VatRate, number>();
  for (const c of computed) {
    byRate.set(c.line.vat, (byRate.get(c.line.vat) ?? 0) + c.paidTotal);
  }
  const vat: VatSummaryRow[] = [...byRate.entries()]
    .map(([rate, gross]) => {
      const v = vatFromGross(gross, rate);
      return { rate, gross, vat: v, net: gross - v };
    })
    .sort((a, b) => rateOrder(b.rate) - rateOrder(a.rate));

  const appliedPromotions: PromotionEffect[] = [...promoAmounts.values()]
    .filter((e) => e.amount > 0)
    .map((e) => ({ id: e.promo.id, name: e.promo.name, kind: e.promo.kind, amount: e.amount }));

  return {
    subtotal,
    discountTotal,
    promotionDiscount,
    appliedPromotions,
    total,
    lines: computed,
    vat,
    itemCount: lines.reduce((s, l) => s + (l.byWeight ? 1 : l.qty), 0),
  };
}

function rateOrder(r: VatRate): number {
  return r === "zw" ? -1 : r;
}

/** Buduje pozycje paragonu z policzonego koszyka. */
export function toReceiptItems(totals: CartTotals): ReceiptItem[] {
  return totals.lines.map((c) => ({
    productId: c.line.productId,
    name: c.line.name,
    unitPrice: c.line.unitPrice,
    qty: c.line.qty,
    byWeight: c.line.byWeight,
    vat: c.line.vat,
    total: c.total,
    discountShare: c.discountShare,
    paidTotal: c.paidTotal,
    refundedQty: 0,
  }));
}

/** Ile punktów klient dostaje za zapłatę kwoty (grosze) przy danym procencie. */
export function pointsForAmount(paidGrosze: number, percent: number): number {
  if (paidGrosze <= 0 || percent <= 0) return 0;
  return round2((paidGrosze * percent) / 100 / 100);
}

/** Maksymalna liczba punktów, którą można wykorzystać w tym koszyku. */
export function maxUsablePoints(customerPoints: number, cartTotal: number): number {
  const byCart = Math.floor(cartTotal) / 100;
  return Math.max(0, Math.min(customerPoints, byCart));
}

/**
 * Wartość zwrotu pozycji przy zwrocie `qty` sztuk (uwzględnia wcześniejsze zwroty).
 * Liczona od kwoty zapłaconej za pozycję (`paidTotal` – po promocjach i rabatach).
 * To wartość sama pozycji – pełny zwrot paragonu liczy `computeReceiptRefund` (limit kwoty zapłaconej).
 */
export function refundLineValue(item: ReceiptItem, alreadyRefunded: number, qty: number): number {
  const paid = Math.max(0, Number(item.paidTotal) || 0);
  const full = Math.round((paid * (alreadyRefunded + qty)) / item.qty);
  const prev = Math.round((paid * alreadyRefunded) / item.qty);
  return Math.max(0, full - prev);
}

/** Pozostała do zwrotu ilość pozycji. */
export function refundableQty(item: ReceiptItem): number {
  return Math.max(0, roundQty(item.qty - (item.refundedQty || 0) - 1e-9));
}

/** Sprawdza, czy paragon ma jeszcze coś do zwrotu. */
export function canRefundReceipt(receipt: Receipt): boolean {
  return receipt.items.some((it) => refundableQty(it) > 0);
}

/** VAT całego paragonu (do raportów). */
export function receiptVatRows(receipt: Receipt): VatSummaryRow[] {
  const map = new Map<VatRate, number>();
  for (const it of receipt.items) {
    const remaining = it.paidTotal - refundedShare(it);
    map.set(it.vat, (map.get(it.vat) ?? 0) + remaining);
  }
  return [...map.entries()].map(([rate, gross]) => {
    const v = vatFromGross(gross, rate);
    return { rate, gross, vat: v, net: gross - v };
  });
}

/** Część wartości pozycji, która została już zwrócona (grosze). */
export function refundedShare(item: ReceiptItem): number {
  if (!item.refundedQty) return 0;
  return Math.round((item.paidTotal * item.refundedQty) / item.qty);
}

/* ------------------------------ zwroty z rabatami ------------------------------ */

export interface RefundPickLine {
  index: number;
  qty: number;
  /** Kwota zwrotu tej pozycji (grosze) – po rabatach i z limitem zapłaty paragonu. */
  amount: number;
  item: ReceiptItem;
}

export interface ReceiptRefund {
  lines: RefundPickLine[];
  /** Łączna kwota do zwrotu (grosze). */
  total: number;
  /** True, gdy wybrano wszystkie pozostałe pozycje (zwrot całego paragonu). */
  wholeReceipt: boolean;
}

/** Kwota faktycznie zapłacona za paragon (po rabatach i odjęciu punktów; grosze). */
export function receiptPaidTotal(receipt: Pick<Receipt, "total">): number {
  return Math.max(0, Math.round(Number(receipt.total) || 0));
}

/**
 * Ile z sumy wartości pozycji po rabatach klient faktycznie zapłacił.
 * Gdy paragon opłacono częściowo punktami, kwota zapłacona jest mniejsza od sumy pozycji –
 * wartości pozycji skalujemy proporcjonalnie do kwoty zapłaconej.
 */
function receiptPayFactor(receipt: Pick<Receipt, "items" | "total">): number {
  const sum = receipt.items.reduce((s, it) => s + Math.max(0, Number(it.paidTotal) || 0), 0);
  if (sum <= 0) return 0;
  return Math.min(1, receiptPaidTotal(receipt) / sum);
}

/** Zwrot części pozycji: proporcjonalnie do kwoty zapłaconej za pozycję (po rabatach), z dopełnianiem groszy. */
function lineRefundAmount(item: ReceiptItem, alreadyRefunded: number, qty: number, factor: number): number {
  if (!item || qty <= 0 || item.qty <= 0) return 0;
  const paid = Math.max(0, Number(item.paidTotal) || 0) * factor;
  const full = Math.round((paid * (alreadyRefunded + qty)) / item.qty);
  const prev = Math.round((paid * alreadyRefunded) / item.qty);
  return Math.max(0, full - prev);
}

/** Dzieli kwotę na części proporcjonalnie do wag (metoda największej reszty, co do grosza). */
function shareProportionally(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (total <= 0 || weights.length === 0) return weights.map(() => 0);
  if (sum <= 0) {
    const base = Math.floor(total / weights.length);
    const out = weights.map(() => base);
    for (let i = 0; i < total - base * weights.length; i++) out[i] += 1;
    return out;
  }
  const exact = weights.map((w) => (total * Math.max(0, w)) / sum);
  const out = exact.map((x) => Math.floor(x));
  let left = total - out.reduce((s, x) => s + x, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < order.length && left > 0; k++, left--) out[order[k].i] += 1;
  return out;
}

/** Skaluje kwoty pozycji tak, aby ich suma wyniosła `total` (proporcjonalnie do kwot pozycji). */
function scaleRefundLines(lines: RefundPickLine[], total: number): void {
  const rawWeights = lines.map((l) => Math.max(0, l.amount));
  const paidWeights = lines.map((l) => Math.max(0, Number(l.item.paidTotal) || 0));
  const weights = rawWeights.some((w) => w > 0)
    ? rawWeights
    : paidWeights.some((w) => w > 0)
      ? paidWeights
      : lines.map(() => 1);
  const shares = shareProportionally(total, weights);
  lines.forEach((l, i) => {
    l.amount = shares[i];
  });
}

/**
 * Liczy zwrot dla wybranych pozycji paragonu (np. `{ 0: 1 }` = 1 sztuka pozycji 0).
 * Zasady:
 *  - kwota zapłacona za pozycję to `paidTotal` (po promocjach i rabatach, które jej dotyczyły),
 *  - zwrot części pozycji: proporcjonalnie do kwoty zapłaconej za tę część,
 *  - zwrot całego paragonu: dokładnie suma zapłacona (minus wcześniejsze zwroty),
 *  - suma zwrotów nigdy nie przekracza kwoty zapłaconej za paragon.
 */
export function computeReceiptRefund(receipt: Receipt, picks: Record<number, number>): ReceiptRefund {
  const factor = receiptPayFactor(receipt);
  const lines: RefundPickLine[] = [];
  let wholeReceipt = true;
  receipt.items.forEach((item, index) => {
    const max = refundableQty(item);
    const asked = Number(picks[index] ?? 0);
    const qty = Math.max(0, Math.min(max, Number.isFinite(asked) ? asked : 0));
    if (max > 0 && Math.abs(qty - max) > 1e-9) wholeReceipt = false;
    if (qty <= 0) return;
    lines.push({
      index,
      qty,
      amount: lineRefundAmount(item, item.refundedQty || 0, qty, factor),
      item,
    });
  });
  if (lines.length === 0) return { lines: [], total: 0, wholeReceipt: false };

  const remainingPaid = Math.max(
    0,
    receiptPaidTotal(receipt) - Math.max(0, Math.round(Number(receipt.refundedTotal) || 0)),
  );
  const rawSum = lines.reduce((s, l) => s + l.amount, 0);
  if (wholeReceipt) {
    if (rawSum !== remainingPaid) scaleRefundLines(lines, remainingPaid);
    return { lines, total: remainingPaid, wholeReceipt: true };
  }
  const total = Math.min(rawSum, remainingPaid);
  if (total !== rawSum) scaleRefundLines(lines, total);
  return { lines, total, wholeReceipt: false };
}

/** Tekst rabatu do paragonu, np. "Karta lojalnościowa -10%, Rabat 5,00 zł". */
export function discountLabel(discounts: { name: string }[], discountTotal: number): string {
  if (discounts.length === 0 || discountTotal === 0) return "";
  return discounts.map((d) => d.name).join(", ");
}
