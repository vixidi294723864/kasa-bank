// Logika koszyka, rabatów, VAT i zwrotów. Same czyste funkcje – łatwe do testowania.
import type {
  AppliedDiscount,
  Discount,
  Product,
  Receipt,
  ReceiptItem,
  VatRate,
  VatSummaryRow,
} from "./types";
import { round2 } from "./money";

export interface CartLine {
  productId: string;
  name: string;
  image: string;
  unitPrice: number;
  qty: number;
  byWeight: boolean;
  unit: "szt" | "kg";
  vat: VatRate;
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

/**
 * Liczy podsumowanie koszyka: wartości pozycji, rabaty (nakładane po kolei),
 * podział rabatu na pozycje (metoda największej reszty) i VAT w rozbiciu na stawki.
 */
export function computeTotals(lines: CartLine[], discounts: AppliedDiscount[] = []): CartTotals {
  const raw = lines.map((line, index) => ({ line, index, total: lineTotal(line) }));
  const subtotal = raw.reduce((s, r) => s + r.total, 0);

  let remaining = subtotal;
  let discountTotal = 0;
  for (const d of discounts) {
    const amount = discountAmount(d, remaining);
    discountTotal += amount;
    remaining -= amount;
  }
  discountTotal = Math.min(discountTotal, subtotal);

  // Podział rabatu na pozycje proporcjonalnie do wartości.
  const shares = raw.map((r) => (subtotal > 0 ? Math.round((r.total * discountTotal) / subtotal) : 0));
  let diff = discountTotal - shares.reduce((s, x) => s + x, 0);
  // Korygujemy różnicę zaokrągleń na pozycjach o największej wartości.
  const order = raw.map((r) => r.index).sort((a, b) => raw[b].total - raw[a].total);
  let oi = 0;
  let guard = 0;
  while (diff !== 0 && order.length > 0 && guard < order.length * 4) {
    const i = order[oi % order.length];
    if (diff > 0 && shares[i] < raw[i].total) {
      shares[i] += 1;
      diff -= 1;
    } else if (diff < 0 && shares[i] > 0) {
      shares[i] -= 1;
      diff += 1;
    }
    oi++;
    guard++;
  }

  const computed: ComputedLine[] = raw.map((r, i) => ({
    line: r.line,
    index: r.index,
    total: r.total,
    discountShare: shares[i],
    paidTotal: r.total - shares[i],
  }));
  const total = computed.reduce((s, c) => s + c.paidTotal, 0);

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

  return {
    subtotal,
    discountTotal,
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

/** Wartość zwrotu pozycji przy zwrocie `qty` sztuk (uwzględnia wcześniejsze zwroty). */
export function refundLineValue(item: ReceiptItem, alreadyRefunded: number, qty: number): number {
  const full = Math.round((item.paidTotal * (alreadyRefunded + qty)) / item.qty);
  const prev = Math.round((item.paidTotal * alreadyRefunded) / item.qty);
  return full - prev;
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

/** Tekst rabatu do paragonu, np. "Karta lojalnościowa -10%, Rabat 5,00 zł". */
export function discountLabel(discounts: AppliedDiscount[], discountTotal: number): string {
  if (discounts.length === 0 || discountTotal === 0) return "";
  return discounts.map((d) => d.name).join(", ");
}
