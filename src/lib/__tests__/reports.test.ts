import { describe, expect, it } from "vitest";
import { buildReport, rangeFor } from "@/lib/reports";
import type { Customer, Receipt, Refund } from "@/lib/types";

function receipt(over: Partial<Receipt>): Receipt {
  return {
    id: "r1",
    storeId: "s1",
    number: "0001/12/2026",
    createdAt: "2026-12-29T10:00:00",
    staffId: "st1",
    staffName: "Kasia",
    customerId: null,
    customerName: null,
    customerNumber: null,
    items: [
      {
        productId: "p1",
        name: "Mleko",
        unitPrice: 500,
        qty: 2,
        byWeight: false,
        vat: 5,
        total: 1000,
        discountShare: 0,
        paidTotal: 1000,
        refundedQty: 0,
      },
    ],
    subtotal: 1000,
    discountTotal: 0,
    discountLabel: "",
    pointsUsed: 0,
    total: 1000,
    payment: "cash",
    cashGiven: 1000,
    change: 0,
    pointsEarned: 0,
    refundedTotal: 0,
    ...over,
  };
}

const range = { key: "today" as const, from: new Date("2026-12-29T00:00:00"), to: new Date("2026-12-29T23:59:59"), label: "Dziś" };

describe("raporty", () => {
  it("zakresy dat: dziś, tydzień, miesiąc", () => {
    const now = new Date("2026-12-29T15:30:00"); // wtorek
    expect(rangeFor("today", now).from.getHours()).toBe(0);
    const week = rangeFor("week", now);
    expect(week.from.getDay()).toBe(1); // poniedziałek
    expect(week.from.getDate()).toBe(28);
    const month = rangeFor("month", now);
    expect(month.from.getDate()).toBe(1);
    expect(month.from.getMonth()).toBe(11);
  });

  it("liczy sprzedaż, płatności, VAT i gotówkę w kasie", () => {
    const receipts = [
      receipt({ id: "r1", total: 1000, payment: "cash", subtotal: 1000 }),
      receipt({
        id: "r2",
        number: "0002/12/2026",
        total: 1230,
        payment: "card",
        subtotal: 1230,
        items: [
          { productId: "p2", name: "Czekolada", unitPrice: 1230, qty: 1, byWeight: false, vat: 23, total: 1230, discountShare: 0, paidTotal: 1230, refundedQty: 0 },
        ],
      }),
      // poza zakresem
      receipt({ id: "r3", createdAt: "2026-12-28T10:00:00", total: 9999 }),
    ];
    const refunds: Refund[] = [
      {
        id: "f1",
        storeId: "s1",
        receiptId: "r1",
        receiptNumber: "0001/12/2026",
        createdAt: "2026-12-29T12:00:00",
        staffId: "st1",
        staffName: "Marek",
        customerId: null,
        customerName: null,
        items: [{ productId: "p1", name: "Mleko", qty: 1, byWeight: false, amount: 500 }],
        amount: 500,
        method: "cash",
      },
    ];
    const rep = buildReport(receipts, refunds, [], range);
    expect(rep.receiptsCount).toBe(2);
    expect(rep.salesGross).toBe(2230);
    expect(rep.paymentCash).toBe(1000);
    expect(rep.paymentCard).toBe(1230);
    expect(rep.refundsTotal).toBe(500);
    expect(rep.refundsCash).toBe(500);
    expect(rep.cashInDrawer).toBe(500);
    expect(rep.salesAfterRefunds).toBe(1730);

    const r5 = rep.vatRows.find((r) => r.rate === 5)!;
    const r23 = rep.vatRows.find((r) => r.rate === 23)!;
    expect(r5.salesGross).toBe(1000);
    expect(r5.salesVat).toBe(48);
    expect(r5.refundsGross).toBe(500);
    expect(r5.refundsVat).toBe(24);
    expect(r5.vatDue).toBe(24);
    expect(r23.salesVat).toBe(230);
    expect(rep.vatDueTotal).toBe(254);
  });

  it("zwroty w punktach nie zmniejszają gotówki w kasie, a zwiększają punkty", () => {
    const receipts = [receipt({ id: "r1", total: 1000, payment: "cash", customerId: "c1", customerName: "Jan Kowalski" })];
    const refunds: Refund[] = [
      {
        id: "f1",
        storeId: "s1",
        receiptId: "r1",
        receiptNumber: "0001/12/2026",
        createdAt: "2026-12-29T12:00:00",
        staffId: "st1",
        staffName: "Marek",
        customerId: "c1",
        customerName: "Jan Kowalski",
        items: [{ productId: "p1", name: "Mleko", qty: 1, byWeight: false, amount: 500 }],
        amount: 500,
        method: "points",
      },
    ];
    const customers: Customer[] = [
      { id: "c1", storeId: "s1", firstName: "Jan", lastName: "Kowalski", number: "12345678", points: 12.5, createdAt: "2026-12-29T09:00:00" },
    ];
    const rep = buildReport(receipts, refunds, customers, range);
    expect(rep.cashInDrawer).toBe(1000);
    expect(rep.refundsPoints).toBe(500);
    expect(rep.refundsCash).toBe(0);
    expect(rep.pointsRefunded).toBe(5);
    expect(rep.customersCount).toBe(1);
    expect(rep.newCustomers).toBe(1);
    expect(rep.customersTotalPoints).toBe(12.5);
  });

  it("top produkty uwzględniają zwrócone sztuki", () => {
    const receipts = [
      receipt({
        id: "r1",
        items: [
          { productId: "p1", name: "Mleko", unitPrice: 500, qty: 4, byWeight: false, vat: 5, total: 2000, discountShare: 0, paidTotal: 2000, refundedQty: 1 },
          { productId: "p2", name: "Chleb", unitPrice: 300, qty: 2, byWeight: false, vat: 5, total: 600, discountShare: 0, paidTotal: 600, refundedQty: 0 },
        ],
        total: 2600,
        subtotal: 2600,
      }),
    ];
    const rep = buildReport(receipts, [], [], range);
    expect(rep.topProducts[0].name).toBe("Mleko");
    expect(rep.topProducts[0].qty).toBe(3);
    expect(rep.topProducts[0].revenue).toBe(1500);
    expect(rep.topProducts[1].qty).toBe(2);
  });

  it("pusty zakres nie wybucha", () => {
    const rep = buildReport([], [], [], range);
    expect(rep.receiptsCount).toBe(0);
    expect(rep.avgBasket).toBe(0);
    expect(rep.vatRows).toHaveLength(0);
    expect(rep.topProducts).toHaveLength(0);
  });
});
