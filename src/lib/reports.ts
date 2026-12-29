// Obliczenia do raportów właściciela (czyste funkcje – łatwe do testowania).
import { vatFromGross } from "./cart";
import { round2 } from "./money";
import type { Customer, Receipt, Refund, VatRate } from "./types";

export type RangeKey = "today" | "week" | "month" | "all" | "custom";

export interface Range {
  key: RangeKey;
  from: Date;
  to: Date;
  label: string;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

/** Zakres daty: dziś, tydzień (od poniedziałku), miesiąc, wszystko albo własny. */
export function rangeFor(key: RangeKey, now = new Date(), custom?: { from: string; to: string }): Range {
  const today = startOfDay(now);
  switch (key) {
    case "today":
      return { key, from: today, to: endOfDay(now), label: "Dziś" };
    case "week": {
      const day = (now.getDay() + 6) % 7; // poniedziałek = 0
      const from = new Date(today);
      from.setDate(from.getDate() - day);
      return { key, from, to: endOfDay(now), label: "Ten tydzień" };
    }
    case "month": {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      return { key, from, to: endOfDay(now), label: "Ten miesiąc" };
    }
    case "all":
      return { key, from: new Date(2000, 0, 1), to: endOfDay(now), label: "Wszystko" };
    case "custom": {
      const f = custom?.from ? new Date(`${custom.from}T00:00:00`) : today;
      const t = custom?.to ? new Date(`${custom.to}T00:00:00`) : today;
      return { key, from: startOfDay(f), to: endOfDay(t), label: "Zakres" };
    }
  }
}

export interface ReportVatRow {
  rate: VatRate;
  salesGross: number;
  salesVat: number;
  refundsGross: number;
  refundsVat: number;
  vatDue: number;
  netSales: number;
}

export interface TopProduct {
  productId: string;
  name: string;
  qty: number;
  revenue: number;
}

export interface TimelineBucket {
  label: string;
  value: number;
  count: number;
}

export interface ReportData {
  receiptsCount: number;
  salesGross: number;
  /** Łączne rabaty i promocje udzielone na paragonach (grosze). */
  discountsTotal: number;
  salesAfterRefunds: number;
  itemsCount: number;
  avgBasket: number;
  paymentCard: number;
  paymentCash: number;
  pointsUsedValue: number;
  pointsEarned: number;
  cashSales: number;
  cashRefunds: number;
  cashInDrawer: number;
  refundsCount: number;
  refundsTotal: number;
  refundsCash: number;
  refundsPoints: number;
  pointsRefunded: number;
  vatRows: ReportVatRow[];
  vatDueTotal: number;
  topProducts: TopProduct[];
  timeline: TimelineBucket[];
  customersCount: number;
  customersTotalPoints: number;
  newCustomers: number;
  pointsLiability: number;
}

const RATE_ORDER: VatRate[] = [23, 8, 5, 0, "zw"];

function inRange(iso: string, r: Range): boolean {
  const t = new Date(iso).getTime();
  return t >= r.from.getTime() && t <= r.to.getTime();
}

/** Buduje pełny raport dla podanych paragonów, zwrotów i klientów w wybranym zakresie dat. */
export function buildReport(receipts: Receipt[], refunds: Refund[], customers: Customer[], range: Range): ReportData {
  const inReceipts = receipts.filter((r) => inRange(r.createdAt, range));
  const inRefunds = refunds.filter((r) => inRange(r.createdAt, range));
  const receiptById = new Map(receipts.map((r) => [r.id, r]));

  const salesGross = inReceipts.reduce((s, r) => s + r.total, 0);
  const discountsTotal = inReceipts.reduce((s, r) => s + (r.discountTotal || 0), 0);
  const paymentCard = inReceipts.filter((r) => r.payment === "card").reduce((s, r) => s + r.total, 0);
  const paymentCash = inReceipts.filter((r) => r.payment === "cash").reduce((s, r) => s + r.total, 0);
  const pointsUsedValue = inReceipts.reduce((s, r) => s + Math.round(r.pointsUsed * 100), 0);
  const pointsEarned = round2(inReceipts.reduce((s, r) => s + r.pointsEarned, 0));
  const itemsCount = inReceipts.reduce((s, r) => s + r.items.reduce((a, it) => a + (it.byWeight ? 1 : it.qty), 0), 0);

  // VAT sprzedaży
  const vat = new Map<VatRate, ReportVatRow>();
  const ensure = (rate: VatRate): ReportVatRow => {
    let row = vat.get(rate);
    if (!row) {
      row = { rate, salesGross: 0, salesVat: 0, refundsGross: 0, refundsVat: 0, vatDue: 0, netSales: 0 };
      vat.set(rate, row);
    }
    return row;
  };
  for (const r of inReceipts) {
    for (const it of r.items) {
      const row = ensure(it.vat);
      row.salesGross += it.paidTotal;
      row.salesVat += vatFromGross(it.paidTotal, it.vat);
    }
  }

  // Zwroty i VAT zwrotów
  let refundsCash = 0;
  let refundsPoints = 0;
  for (const rf of inRefunds) {
    if (rf.method === "cash") refundsCash += rf.amount;
    else refundsPoints += rf.amount;
    const rc = receiptById.get(rf.receiptId);
    for (const it of rf.items) {
      const orig = rc?.items.find((x) => x.productId === it.productId || x.name === it.name);
      const rate: VatRate = orig?.vat ?? 23;
      const row = ensure(rate);
      row.refundsGross += it.amount;
      row.refundsVat += vatFromGross(it.amount, rate);
    }
  }
  const vatRows = [...vat.values()]
    .map((row) => ({
      ...row,
      vatDue: row.salesVat - row.refundsVat,
      netSales: row.salesGross - row.salesVat,
    }))
    .sort((a, b) => RATE_ORDER.indexOf(a.rate) - RATE_ORDER.indexOf(b.rate));
  const vatDueTotal = vatRows.reduce((s, r) => s + r.vatDue, 0);

  const refundsTotal = inRefunds.reduce((s, r) => s + r.amount, 0);

  // Najlepiej sprzedające się produkty (ilość sprzedana minus zwrócona)
  const productMap = new Map<string, TopProduct>();
  for (const r of inReceipts) {
    for (const it of r.items) {
      const p = productMap.get(it.productId) ?? { productId: it.productId, name: it.name, qty: 0, revenue: 0 };
      p.qty += it.qty - (it.refundedQty || 0);
      p.revenue += Math.round((it.paidTotal * (it.qty - (it.refundedQty || 0))) / it.qty);
      productMap.set(it.productId, p);
    }
  }
  const topProducts = [...productMap.values()]
    .filter((p) => p.qty > 0)
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 8);

  // Sprzedaż w czasie
  const spanMs = range.to.getTime() - range.from.getTime();
  const hourly = spanMs <= 36 * 3600 * 1000;
  const buckets = new Map<string, TimelineBucket>();
  const keyOf = (d: Date) =>
    hourly
      ? `${String(d.getHours()).padStart(2, "0")}:00`
      : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  for (const r of inReceipts) {
    const k = keyOf(new Date(r.createdAt));
    const b = buckets.get(k) ?? { label: k, value: 0, count: 0 };
    b.value += r.total;
    b.count += 1;
    buckets.set(k, b);
  }
  let timeline: TimelineBucket[];
  if (hourly) {
    timeline = [];
    for (let h = 6; h <= 23; h++) {
      const k = `${String(h).padStart(2, "0")}:00`;
      timeline.push(buckets.get(k) ?? { label: k, value: 0, count: 0 });
    }
  } else {
    const days: TimelineBucket[] = [];
    const cur = new Date(range.from);
    cur.setHours(0, 0, 0, 0);
    const last = new Date(range.to);
    last.setHours(0, 0, 0, 0);
    let guard = 0;
    while (cur.getTime() <= last.getTime() && guard < 400) {
      const k = keyOf(cur);
      const b = buckets.get(k) ?? { label: k, value: 0, count: 0 };
      days.push(b);
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    timeline = days.slice(-62);
  }

  const newCustomers = customers.filter((c) => inRange(c.createdAt, range)).length;
  const customersTotalPoints = round2(customers.reduce((s, c) => s + c.points, 0));

  return {
    receiptsCount: inReceipts.length,
    salesGross,
    discountsTotal,
    salesAfterRefunds: salesGross - refundsTotal,
    itemsCount,
    avgBasket: inReceipts.length > 0 ? Math.round(salesGross / inReceipts.length) : 0,
    paymentCard,
    paymentCash,
    pointsUsedValue,
    pointsEarned,
    cashSales: paymentCash,
    cashRefunds: refundsCash,
    cashInDrawer: paymentCash - refundsCash,
    refundsCount: inRefunds.length,
    refundsTotal,
    refundsCash,
    refundsPoints,
    pointsRefunded: round2(refundsPoints / 100),
    vatRows,
    vatDueTotal,
    topProducts,
    timeline,
    customersCount: customers.length,
    customersTotalPoints,
    newCustomers,
    pointsLiability: customersTotalPoints,
  };
}
