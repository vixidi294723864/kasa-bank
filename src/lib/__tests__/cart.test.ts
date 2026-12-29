import { describe, expect, it } from "vitest";
import {
  addToCart,
  canRefundReceipt,
  computeTotals,
  discountAmount,
  maxUsablePoints,
  pointsForAmount,
  refundLineValue,
  refundableQty,
  removeLine,
  setLineQty,
  toReceiptItems,
  vatFromGross,
  type CartLine,
} from "@/lib/cart";
import { fmtPln, parsePln, parseWeight, pointsToGrosze, round2 } from "@/lib/money";
import type { Product, Receipt } from "@/lib/types";

function product(over: Partial<Product> = {}): Product {
  return {
    id: "p1",
    storeId: "s1",
    name: "Mleko 3,2% 1 l",
    price: 449,
    vat: 5,
    categoryId: "c1",
    image: "/images/x.webp",
    byWeight: false,
    unit: "szt",
    barcode: "5901234567890",
    ...over,
  };
}

describe("koszyk", () => {
  it("dodaje produkt i łączy kolejne sztuki", () => {
    let lines = addToCart([], product(), 1);
    lines = addToCart(lines, product(), 2);
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(3);
  });

  it("dodaje produkty na wagę z ułamkową ilością", () => {
    const apples = product({ id: "p2", name: "Jabłka", price: 499, byWeight: true, unit: "kg", vat: 5 });
    const lines = addToCart([], apples, 0.35);
    expect(lines[0].qty).toBe(0.35);
    const totals = computeTotals(lines);
    expect(totals.subtotal).toBe(Math.round(499 * 0.35));
  });

  it("zmienia ilość i usuwa pozycje", () => {
    let lines = addToCart([], product(), 1);
    lines = setLineQty(lines, "p1", 5);
    expect(lines[0].qty).toBe(5);
    lines = setLineQty(lines, "p1", 0);
    expect(lines).toHaveLength(0);
    lines = addToCart(addToCart([], product()), product({ id: "p9" }), 1);
    expect(removeLine(lines, "p1")).toHaveLength(1);
  });
});

describe("rabaty i VAT", () => {
  const lines: CartLine[] = [
    { productId: "a", name: "A", image: "", unitPrice: 1000, qty: 1, byWeight: false, unit: "szt", vat: 23 },
    { productId: "b", name: "B", image: "", unitPrice: 500, qty: 2, byWeight: false, unit: "szt", vat: 5 },
  ];

  it("liczy rabat kwotowy i procentowy po kolei", () => {
    expect(discountAmount({ key: "1", name: "x", type: "amount", value: 500 }, 2000)).toBe(500);
    expect(discountAmount({ key: "1", name: "x", type: "percent", value: 10 }, 2000)).toBe(200);
    expect(discountAmount({ key: "1", name: "x", type: "amount", value: 9999 }, 2000)).toBe(2000);
    expect(discountAmount({ key: "1", name: "x", type: "amount", value: 9999 }, 1500)).toBe(1500);
    expect(discountAmount({ key: "1", name: "x", type: "amount", value: 300 }, 0)).toBe(0);
  });

  it("rozdziela rabat na pozycje bez zgubienia grosza", () => {
    const totals = computeTotals(lines, [{ key: "d", name: "Rabat 10%", type: "percent", value: 10 }]);
    expect(totals.subtotal).toBe(2000);
    expect(totals.discountTotal).toBe(200);
    expect(totals.total).toBe(1800);
    expect(totals.lines.reduce((s, l) => s + l.paidTotal, 0)).toBe(1800);
    expect(totals.lines.reduce((s, l) => s + l.discountShare, 0)).toBe(200);
    // 10% z 1000 zł = 100 gr, 10% z 1000 gr = 100 gr
    expect(totals.lines[0].paidTotal).toBe(900);
    expect(totals.lines[1].paidTotal).toBe(900);
  });

  it("dzieli okrągły rabat 1 gr między pozycje (największa reszta)", () => {
    const three: CartLine[] = [1, 2, 3].map((n) => ({
      productId: `p${n}`,
      name: `P${n}`,
      image: "",
      unitPrice: 1000,
      qty: 1,
      byWeight: false,
      unit: "szt",
      vat: 23,
    }));
    const totals = computeTotals(three, [{ key: "d", name: "1 gr", type: "amount", value: 1 }]);
    expect(totals.total).toBe(2999);
    expect(totals.lines.reduce((s, l) => s + l.discountShare, 0)).toBe(1);
  });

  it("VAT z ceny brutto wg stawek", () => {
    expect(vatFromGross(12300, 23)).toBe(2300);
    expect(vatFromGross(10800, 8)).toBe(800);
    expect(vatFromGross(10500, 5)).toBe(500);
    expect(vatFromGross(10000, 0)).toBe(0);
    expect(vatFromGross(10000, "zw")).toBe(0);
  });

  it("VAT koszyka w rozbiciu na stawki", () => {
    const totals = computeTotals(lines);
    const r23 = totals.vat.find((r) => r.rate === 23)!;
    const r5 = totals.vat.find((r) => r.rate === 5)!;
    expect(r23.gross).toBe(1000);
    expect(r23.vat).toBe(187);
    expect(r5.gross).toBe(1000);
    expect(r5.vat).toBe(48);
    expect(totals.vat.reduce((s, r) => s + r.gross, 0)).toBe(totals.total);
  });
});

describe("punkty", () => {
  it("nalicza punkty jako procent zapłaty", () => {
    expect(pointsForAmount(10000, 5)).toBe(5);
    expect(pointsForAmount(1550, 5)).toBe(0.78);
    expect(pointsForAmount(0, 5)).toBe(0);
  });

  it("ogranicza użycie punktów do salda i wartości rachunku", () => {
    expect(maxUsablePoints(50, 2000)).toBe(20);
    expect(maxUsablePoints(5.5, 2000)).toBe(5.5);
    expect(maxUsablePoints(10, 1550)).toBe(15.5 > 10 ? 10 : 15.5);
    expect(pointsToGrosze(12.345)).toBe(1235);
  });
});

describe("zwroty", () => {
  const receipt: Receipt = {
    id: "r1",
    storeId: "s1",
    number: "0001/12/2026",
    createdAt: new Date().toISOString(),
    staffId: "x",
    staffName: "Kasia",
    customerId: null,
    customerName: null,
    customerNumber: null,
    items: [
      {
        productId: "p1",
        name: "Czekolada",
        unitPrice: 500,
        qty: 3,
        byWeight: false,
        vat: 23,
        total: 1500,
        discountShare: 0,
        paidTotal: 1500,
        refundedQty: 0,
      },
      {
        productId: "p2",
        name: "Jabłka",
        unitPrice: 400,
        qty: 0.5,
        byWeight: true,
        vat: 5,
        total: 200,
        discountShare: 0,
        paidTotal: 200,
        refundedQty: 0,
      },
    ],
    subtotal: 1700,
    discountTotal: 0,
    discountLabel: "",
    pointsUsed: 0,
    total: 1700,
    payment: "cash",
    cashGiven: 2000,
    change: 300,
    pointsEarned: 0,
    refundedTotal: 0,
  };

  it("liczy wartość zwrotu częściowego i pilnuje sumy", () => {
    const item = receipt.items[0];
    expect(refundLineValue(item, 0, 1)).toBe(500);
    expect(refundLineValue(item, 1, 1)).toBe(500);
    expect(refundLineValue(item, 2, 1)).toBe(500);
    expect(refundableQty(item)).toBe(3);
    expect(refundLineValue(receipt.items[1], 0, 0.25)).toBe(100);
    expect(refundableQty(receipt.items[1])).toBe(0.5);
  });

  it("nie pozwala zwrócić więcej niż kupiono (częściowe zwroty wielokrotne)", () => {
    const item = { ...receipt.items[0], paidTotal: 1000, qty: 3 }; // 10,00 zł za 3 szt.
    // 1 szt. = 333 gr, kolejne porcje dopełniają do pełnej kwoty.
    const first = refundLineValue(item, 0, 1);
    const second = refundLineValue(item, 1, 1);
    const third = refundLineValue(item, 2, 1);
    expect(first + second + third).toBe(1000);
    expect(canRefundReceipt({ ...receipt, items: [{ ...item, refundedQty: 3 }] })).toBe(false);
  });

  it("toReceiptItems zachowuje kwoty po rabacie", () => {
    const lines = addToCart([], product({ price: 1000 }), 2);
    const totals = computeTotals(lines, [{ key: "d", name: "Rabat 2 zł", type: "amount", value: 200 }]);
    const items = toReceiptItems(totals);
    expect(items[0].total).toBe(2000);
    expect(items[0].discountShare).toBe(200);
    expect(items[0].paidTotal).toBe(1800);
    expect(items[0].refundedQty).toBe(0);
  });
});

describe("formatowanie kwot", () => {
  it("formatuje i parsuje złote", () => {
    expect(fmtPln(1234)).toBe("12,34 zł");
    expect(fmtPln(5)).toBe("0,05 zł");
    expect(parsePln("12,50")).toBe(1250);
    expect(parsePln("12.5")).toBe(1250);
    expect(parsePln("20")).toBe(2000);
    expect(parsePln("abc")).toBeNull();
    expect(parsePln("12,345")).toBeNull();
  });

  it("parsuje wagę", () => {
    expect(parseWeight("0,35")).toBe(0.35);
    expect(parseWeight("1")).toBe(1);
    expect(parseWeight("0")).toBeNull();
    expect(parseWeight("abc")).toBeNull();
  });

  it("zaokrągla do dwóch miejsc", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
  });
});
