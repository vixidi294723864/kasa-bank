import { describe, expect, it } from "vitest";
import {
  computeReceiptRefund,
  computeTotals,
  roundQty,
  toReceiptItems,
  type CartLine,
  type CartTotals,
} from "@/lib/cart";
import type { Promotion, Receipt } from "@/lib/types";

function promo(over: Partial<Promotion>): Promotion {
  return {
    id: "prm1",
    storeId: "s1",
    name: "Promocja",
    kind: "product",
    active: true,
    discountType: "percent",
    value: 10,
    ...over,
  };
}

function line(over: Partial<CartLine> = {}): CartLine {
  return {
    productId: "p1",
    name: "Czekolada",
    image: "",
    unitPrice: 500,
    qty: 3,
    byWeight: false,
    unit: "szt",
    vat: 23,
    categoryId: "c1",
    ...over,
  };
}

function receiptFrom(totals: CartTotals, over: Partial<Receipt> = {}): Receipt {
  return {
    id: "r1",
    storeId: "s1",
    number: "0001/12/2026",
    createdAt: new Date().toISOString(),
    staffId: "x",
    staffName: "Kasia",
    customerId: null,
    customerName: null,
    customerNumber: null,
    items: toReceiptItems(totals),
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    discountLabel: "",
    pointsUsed: 0,
    total: totals.total,
    payment: "cash",
    cashGiven: 0,
    change: 0,
    pointsEarned: 0,
    refundedTotal: 0,
    ...over,
  };
}

/** Zapisuje zwrot tak jak aplikacja (aktualizuje refundedQty i refundedTotal). */
function applyRefund(receipt: Receipt, picks: Record<number, number>): { receipt: Receipt; amount: number } {
  const calc = computeReceiptRefund(receipt, picks);
  const picked = new Map(calc.lines.map((l) => [l.index, l.qty]));
  return {
    amount: calc.total,
    receipt: {
      ...receipt,
      items: receipt.items.map((it, i) => {
        const q = picked.get(i);
        return q ? { ...it, refundedQty: roundQty((it.refundedQty || 0) + q) } : it;
      }),
      refundedTotal: receipt.refundedTotal + calc.total,
    },
  };
}

describe("zwroty uwzględniają rabaty", () => {
  it("2+1 gratis: zwrot 1 z 3 sztuk zwraca 1/3 zapłaconej kwoty, a nie pełną cenę", () => {
    const deal = promo({ id: "n1", name: "2+1 gratis", productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    const t = computeTotals([line({ qty: 3, unitPrice: 500 })], [], [deal]);
    const receipt = receiptFrom(t);
    expect(receipt.items[0].total).toBe(1500);
    expect(receipt.items[0].paidTotal).toBe(1000); // zapłacono za 2 szt., trzecia gratis
    expect(receipt.total).toBe(1000);

    expect(computeReceiptRefund(receipt, { 0: 1 }).total).toBe(333); // nie 5,00 zł
    expect(computeReceiptRefund(receipt, { 0: 2 }).total).toBe(667);
    const full = computeReceiptRefund(receipt, { 0: 3 });
    expect(full.total).toBe(1000); // nie 15,00 zł
    expect(full.wholeReceipt).toBe(true);
  });

  it("zwrot całej pozycji i całego paragonu zwraca dokładnie kwotę zapłaconą", () => {
    const deal = promo({ id: "n1", name: "2+1 gratis", productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    const t = computeTotals(
      [line({ productId: "p1", qty: 3, unitPrice: 500 }), line({ productId: "p2", name: "Mleko", qty: 1, unitPrice: 400, categoryId: "c2" })],
      [],
      [deal],
    );
    const receipt = receiptFrom(t);
    expect(receipt.total).toBe(1400); // 10,00 + 4,00
    expect(computeReceiptRefund(receipt, { 0: 3 }).total).toBe(1000);
    expect(computeReceiptRefund(receipt, { 1: 1 }).total).toBe(400);
    expect(computeReceiptRefund(receipt, { 0: 3, 1: 1 }).total).toBe(1400);
  });

  it("zwroty częściowe sumują się do zapłaconej kwoty i nigdy jej nie przekraczają", () => {
    const deal = promo({ id: "n1", name: "2+1 gratis", productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    let receipt = receiptFrom(computeTotals([line({ qty: 3, unitPrice: 500 })], [], [deal]));
    const parts: number[] = [];
    let totalRefunded = 0;
    for (let i = 0; i < 3; i++) {
      const { receipt: next, amount } = applyRefund(receipt, { 0: 1 });
      parts.push(amount);
      totalRefunded += amount;
      expect(totalRefunded).toBeLessThanOrEqual(receipt.total);
      receipt = next;
    }
    expect(parts).toEqual([333, 334, 333]);
    expect(totalRefunded).toBe(1000);
    expect(receipt.refundedTotal).toBe(1000);
    expect(computeReceiptRefund(receipt, { 0: 1 }).total).toBe(0); // nie ma już czego zwracać
  });

  it("rabat z kartą (procent): zwrot proporcjonalny do kwoty po rabacie", () => {
    const card = promo({ id: "l1", kind: "loyalty", scope: "all", discountType: "percent", value: 10 });
    const t = computeTotals(
      [line({ productId: "p1", qty: 2, unitPrice: 1000 }), line({ productId: "p2", name: "Mleko", qty: 1, unitPrice: 500, categoryId: "c2" })],
      [],
      [card],
      true,
    );
    const receipt = receiptFrom(t, { customerId: "cus1", customerName: "Jan Kowalski" });
    expect(receipt.items[0].paidTotal).toBe(1800);
    expect(receipt.items[1].paidTotal).toBe(450);
    expect(receipt.total).toBe(2250);
    expect(computeReceiptRefund(receipt, { 0: 1 }).total).toBe(900);
    expect(computeReceiptRefund(receipt, { 1: 1 }).total).toBe(450);
    expect(computeReceiptRefund(receipt, { 0: 2, 1: 1 }).total).toBe(2250);
  });

  it("próg kwotowy (procent): zwrot części i całości po rabacie", () => {
    const threshold = promo({ id: "c1", kind: "cart", scope: "all", threshold: 5000, discountType: "percent", value: 10 });
    const t = computeTotals(
      [line({ productId: "p1", qty: 1, unitPrice: 4000, categoryId: "nabial" }), line({ productId: "p2", qty: 1, unitPrice: 2000, categoryId: "napoje" })],
      [],
      [threshold],
    );
    const receipt = receiptFrom(t);
    expect(receipt.discountTotal).toBe(600);
    expect(receipt.items[0].paidTotal).toBe(3600);
    expect(receipt.items[1].paidTotal).toBe(1800);
    expect(receipt.total).toBe(5400);

    expect(computeReceiptRefund(receipt, { 0: 1 }).total).toBe(3600);
    expect(computeReceiptRefund(receipt, { 1: 1 }).total).toBe(1800);
    const { receipt: afterPartial } = applyRefund(receipt, { 1: 1 });
    // Po zwrocie jednej pozycji zwrot pozostałej części to zwrot całego paragonu = dokładnie reszta zapłaty.
    const rest = computeReceiptRefund(afterPartial, { 0: 1 });
    expect(rest.wholeReceipt).toBe(true);
    expect(rest.total).toBe(3600);
    expect(1800 + rest.total).toBe(5400);
  });

  it("rabat niestandardowy kwotowy i procentowy", () => {
    const amount = computeTotals([line({ qty: 3, unitPrice: 1000 })], [{ key: "cus", name: "Rabat 2 zł", type: "amount", value: 200 }]);
    const r1 = receiptFrom(amount);
    expect(r1.items[0].paidTotal).toBe(2800);
    expect(computeReceiptRefund(r1, { 0: 1 }).total).toBe(933);
    expect(computeReceiptRefund(r1, { 0: 2 }).total).toBe(1867);
    expect(computeReceiptRefund(r1, { 0: 3 }).total).toBe(2800);

    const percent = computeTotals(
      [line({ productId: "p1", qty: 2, unitPrice: 500 }), line({ productId: "p2", qty: 1, unitPrice: 300, categoryId: "c2" })],
      [{ key: "cus2", name: "Rabat 10%", type: "percent", value: 10 }],
    );
    const r2 = receiptFrom(percent);
    expect(r2.total).toBe(1170);
    expect(computeReceiptRefund(r2, { 0: 1 }).total).toBe(450);
    expect(computeReceiptRefund(r2, { 0: 2, 1: 1 }).total).toBe(1170);
  });

  it("zwrot całego paragonu po wcześniejszym zwrocie części zwraca resztę zapłaty", () => {
    const t = computeTotals(
      [line({ productId: "p1", qty: 2, unitPrice: 500 }), line({ productId: "p2", qty: 1, unitPrice: 600, categoryId: "c2" })],
      [{ key: "cus", name: "Rabat 1 zł", type: "amount", value: 100 }],
    );
    let receipt = receiptFrom(t);
    expect(receipt.total).toBe(1500);
    const first = applyRefund(receipt, { 0: 1 });
    expect(first.amount).toBe(469);
    receipt = first.receipt;
    const rest = computeReceiptRefund(receipt, { 0: 1, 1: 1 });
    expect(rest.wholeReceipt).toBe(true);
    expect(rest.total).toBe(1031);
    expect(first.amount + rest.total).toBe(1500);
  });

  it("paragon opłacony punktami: zwrot całego paragonu = dokładnie suma zapłacona, części nie przekraczają zapłaty", () => {
    const t = computeTotals(
      [line({ productId: "p1", qty: 2, unitPrice: 1000 }), line({ productId: "p2", qty: 1, unitPrice: 1000, categoryId: "c2" })],
    );
    // 30,00 zł wartości, 5 punktów (5 zł) → zapłacono 25,00 zł
    let receipt = receiptFrom(t, { pointsUsed: 5, total: 2500, customerId: "cus1" });
    expect(computeReceiptRefund(receipt, { 0: 2, 1: 1 }).total).toBe(2500);

    const a = applyRefund(receipt, { 1: 1 });
    expect(a.amount).toBe(833);
    receipt = a.receipt;
    const b = applyRefund(receipt, { 0: 1 });
    expect(b.amount).toBe(833);
    receipt = b.receipt;
    const rest = computeReceiptRefund(receipt, { 0: 1 });
    expect(rest.wholeReceipt).toBe(true);
    expect(rest.total).toBe(834);
    expect(a.amount + b.amount + rest.total).toBe(2500);
    expect(a.amount + b.amount + rest.total).toBeLessThanOrEqual(receipt.total);
  });
});
