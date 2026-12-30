import { describe, expect, it } from "vitest";
import { computeTotals, type CartLine } from "@/lib/cart";
import { productsWithPromo, productPromoDiscount, promoDescription, tilePromo } from "@/lib/promotions";
import type { Product, Promotion } from "@/lib/types";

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
    unitPrice: 300,
    qty: 3,
    byWeight: false,
    unit: "szt",
    vat: 23,
    categoryId: "c1",
    ...over,
  };
}

function product(over: Partial<Product> = {}): Product {
  return {
    id: "p1",
    storeId: "s1",
    name: "Czekolada",
    price: 300,
    vat: 23,
    categoryId: "c1",
    image: "/x.webp",
    byWeight: false,
    unit: "szt",
    barcode: "5901234567890",
    ...over,
  };
}

describe("promocja na artykuł", () => {
  it("procent od ilości działa dopiero od progu", () => {
    const p = promo({ productId: "p1", mode: "quantity", minQty: 3, discountType: "percent", value: 20 });
    expect(productPromoDiscount(p, line({ qty: 2 }), 600)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 3 }), 900)).toBe(180);
    expect(productPromoDiscount(p, line({ qty: 5 }), 1500)).toBe(300);
  });

  it("zawsze: procent i kwota od sztuki", () => {
    const pct = promo({ productId: "p1", mode: "always", minQty: 1, discountType: "percent", value: 10 });
    expect(productPromoDiscount(pct, line({ qty: 2 }), 600)).toBe(60);
    const amt = promo({ productId: "p1", mode: "always", minQty: 1, discountType: "amount_per_unit", value: 100 });
    expect(productPromoDiscount(amt, line({ qty: 3 }), 900)).toBe(300);
    // rabat nie przekracza wartości pozycji
    expect(productPromoDiscount(amt, line({ qty: 1, unitPrice: 50 }), 50)).toBe(50);
  });

  it("cena za N sztuk liczy pełne zestawy", () => {
    // 2 szt. za 5 zł, cena zwykła 3 zł/szt. → oszczędność 1 zł na zestawie
    const p = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "bundle_price", value: 500 });
    expect(productPromoDiscount(p, line({ qty: 1 }), 300)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 2 }), 600)).toBe(100);
    expect(productPromoDiscount(p, line({ qty: 3 }), 900)).toBe(100);
    expect(productPromoDiscount(p, line({ qty: 4 }), 1200)).toBe(200);
    // brak rabatu, gdy cena zestawu nie jest niższa
    expect(productPromoDiscount({ ...p, value: 600 }, line({ qty: 2 }), 600)).toBe(0);
  });

  it("jedna promocja artykułowa na pozycję – wygrywa największa", () => {
    const lines = [line({ productId: "p1", qty: 2, unitPrice: 500 }),
      line({ productId: "p2", name: "Mleko", qty: 2, unitPrice: 400, categoryId: "c2" })];
    const promos = [
      promo({ id: "a", productId: "p1", mode: "always", minQty: 1, discountType: "percent", value: 10 }),
      promo({ id: "b", productId: "p1", mode: "always", minQty: 1, discountType: "amount_per_unit", value: 150 }),
    ];
    const totals = computeTotals(lines, [], promos, false);
    // p1: 2*(500-150) = 700; p2: 800
    expect(totals.subtotal).toBe(1800);
    expect(totals.discountTotal).toBe(300);
    expect(totals.total).toBe(1500);
    expect(totals.lines[0].paidTotal).toBe(700);
    expect(totals.appliedPromotions).toHaveLength(1);
    expect(totals.appliedPromotions[0].id).toBe("b");
  });
});

describe("promocja na zakupy (próg kwotowy)", () => {
  it("działa po osiągnięciu progu: procent na wszystkie artykuły", () => {
    const lines = [line({ productId: "p1", qty: 1, unitPrice: 2500 })]; // 25 zł
    const p = promo({ id: "c1", kind: "cart", scope: "all", threshold: 5000, discountType: "percent", value: 5 });
    expect(computeTotals(lines, [], [p]).discountTotal).toBe(0); // 25 zł < 50 zł
    const big = computeTotals([line({ productId: "p1", qty: 2, unitPrice: 2500 }), line({ productId: "p2", qty: 1, unitPrice: 500 })], [], [p]);
    expect(big.subtotal).toBe(5500);
    expect(big.discountTotal).toBe(275);
    expect(big.total).toBe(5225);
  });

  it("kwota rabatu przy progu 50 zł", () => {
    const lines = [line({ productId: "p1", qty: 2, unitPrice: 2500 })];
    const p = promo({ id: "c2", kind: "cart", scope: "all", threshold: 5000, discountType: "amount", value: 200 });
    const t = computeTotals(lines, [], [p]);
    expect(t.discountTotal).toBe(200);
    expect(t.total).toBe(4800);
    expect(t.lines.reduce((s, l) => s + l.discountShare, 0)).toBe(200);
  });

  it("zakres: tylko kategoria i wszystkie oprócz kategorii", () => {
    const lines = [
      line({ productId: "p1", qty: 1, unitPrice: 6000, categoryId: "nabial" }),
      line({ productId: "p2", qty: 1, unitPrice: 4000, categoryId: "napoje" }),
    ];
    const onlyDairy = promo({ id: "c3", kind: "cart", scope: "category", categoryId: "nabial", threshold: 3000, discountType: "percent", value: 10 });
    const t1 = computeTotals(lines, [], [onlyDairy]);
    expect(t1.discountTotal).toBe(600); // 10% z 60 zł
    expect(t1.lines[0].paidTotal).toBe(5400);
    expect(t1.lines[1].paidTotal).toBe(4000);

    const exceptDrinks = promo({ id: "c4", kind: "cart", scope: "category_except", categoryId: "napoje", threshold: 3000, discountType: "percent", value: 10 });
    const t2 = computeTotals(lines, [], [exceptDrinks]);
    expect(t2.discountTotal).toBe(600);
    expect(t2.lines[0].paidTotal).toBe(5400);
    expect(t2.lines[1].paidTotal).toBe(4000);

    // próg liczony od wartości objętych artykułów: nabiał 60 zł >= 70 zł? nie
    const highThreshold = promo({ id: "c5", kind: "cart", scope: "category", categoryId: "nabial", threshold: 7000, discountType: "percent", value: 10 });
    expect(computeTotals(lines, [], [highThreshold]).discountTotal).toBe(0);
  });
});

describe("promocja z kartą lojalnościową", () => {
  const lines = [
    line({ productId: "pomidor", qty: 2, unitPrice: 800, categoryId: "warzywa" }),
    line({ productId: "mleko", qty: 1, unitPrice: 400, categoryId: "nabial" }),
    line({ productId: "chleb", qty: 1, unitPrice: 500, categoryId: "pieczywo" }),
  ];

  it("nie działa bez zeskanowanej karty", () => {
    const p = promo({ id: "l1", kind: "loyalty", scope: "all", discountType: "percent", value: 5 });
    expect(computeTotals(lines, [], [p], false).discountTotal).toBe(0);
    expect(computeTotals(lines, [], [p], true).discountTotal).toBe(125); // 5% z 2500
  });

  it("pomidory -50% i nabiał -10% z kartą", () => {
    const promos = [
      promo({ id: "l1", kind: "loyalty", scope: "product", productId: "pomidor", discountType: "percent", value: 50 }),
      promo({ id: "l2", kind: "loyalty", scope: "category", categoryId: "nabial", discountType: "percent", value: 10 }),
    ];
    const t = computeTotals(lines, [], promos, true);
    expect(t.lines[0].paidTotal).toBe(800); // 16 zł - 8 zł
    expect(t.lines[1].paidTotal).toBe(360);
    expect(t.lines[2].paidTotal).toBe(500);
    expect(t.discountTotal).toBe(840);
    expect(t.total).toBe(1660);
  });

  it("procenty z karty się sumują (maks. 100%)", () => {
    const promos = [
      promo({ id: "l1", kind: "loyalty", scope: "category", categoryId: "nabial", discountType: "percent", value: 10 }),
      promo({ id: "l2", kind: "loyalty", scope: "all", discountType: "percent", value: 5 }),
    ];
    const t = computeTotals(lines, [], promos, true);
    expect(t.lines[0].paidTotal).toBe(1520); // 1600 - 5%
    expect(t.lines[1].paidTotal).toBe(340); // 400 - 15%
    expect(t.lines[2].paidTotal).toBe(475); // 500 - 5%
  });

  it("kwota z kartą na cały koszyk", () => {
    const p = promo({ id: "l3", kind: "loyalty", scope: "all", discountType: "amount", value: 300 });
    const t = computeTotals(lines, [], [p], true);
    expect(t.discountTotal).toBe(300);
    expect(t.total).toBe(2200);
    expect(t.lines.reduce((s, l) => s + l.paidTotal, 0)).toBe(2200);
  });
});

describe("łączenie promocji, rabatów i VAT", () => {
  it("kolejność: artykuł → karta → próg → rabat ręczny", () => {
    const lines = [line({ productId: "p1", qty: 2, unitPrice: 1000, categoryId: "c1" })]; // 20 zł
    const promos = [
      promo({ id: "prod", productId: "p1", mode: "always", minQty: 1, discountType: "percent", value: 10 }), // -2 zł → 18 zł
      promo({ id: "loy", kind: "loyalty", scope: "all", discountType: "percent", value: 10 }), // -1,80 → 16,20
      promo({ id: "cart", kind: "cart", scope: "all", threshold: 1000, discountType: "percent", value: 10 }), // -1,62 → 14,58
    ];
    const t = computeTotals(lines, [{ key: "m", name: "Rabat ręczny 1 zł", type: "amount", value: 100 }], promos, true);
    expect(t.subtotal).toBe(2000);
    expect(t.promotionDiscount).toBe(542); // 200 + 180 + 162
    expect(t.discountTotal).toBe(642);
    expect(t.total).toBe(1358);
    expect(t.appliedPromotions.map((p) => p.id)).toEqual(["prod", "loy", "cart"]);
    expect(t.vat.reduce((s, r) => s + r.gross, 0)).toBe(t.total);
  });

  it("jedna rzecz nigdy nie kosztuje mniej niż 0 zł", () => {
    const lines = [line({ productId: "p1", qty: 1, unitPrice: 500, categoryId: "c1" })];
    const promos = [
      promo({ id: "a", productId: "p1", mode: "always", minQty: 1, discountType: "percent", value: 100 }),
      promo({ id: "b", kind: "loyalty", scope: "all", discountType: "amount", value: 5000 }),
      promo({ id: "c", kind: "cart", scope: "all", threshold: 1, discountType: "amount", value: 5000 }),
    ];
    const t = computeTotals(lines, [{ key: "m", name: "x", type: "percent", value: 50 }], promos, true);
    expect(t.total).toBe(0);
    expect(t.discountTotal).toBe(500);
    expect(t.lines[0].paidTotal).toBe(0);
  });
});

describe("promocja „kup N, kolejna taniej” (N+1)", () => {
  it("2+1 gratis: rabat tylko przy pełnych grupach 3 sztuk", () => {
    const p = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    expect(productPromoDiscount(p, line({ qty: 2 }), 600)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 3 }), 900)).toBe(300);
    // pełne grupy po 3 szt.: 5 szt. = jedna grupa (2+1) i 2 szt. w normalnej cenie
    expect(productPromoDiscount(p, line({ qty: 5 }), 1500)).toBe(300);
    // 6 szt. = dwie pełne grupy (2+1 i 2+1)
    expect(productPromoDiscount(p, line({ qty: 6 }), 1800)).toBe(600);
    expect(productPromoDiscount(p, line({ qty: 8 }), 2400)).toBe(600);
    expect(productPromoDiscount(p, line({ qty: 9 }), 2700)).toBe(900);
  });

  it("dodatkowa sztuka za 1 grosz", () => {
    // 1+1: kup 1, kolejna za 1 grosz; cena 5 zł
    const p = promo({ productId: "p1", mode: "quantity", minQty: 1, discountType: "next_penny", value: 0 });
    expect(productPromoDiscount(p, line({ qty: 1, unitPrice: 500 }), 500)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 2, unitPrice: 500 }), 1000)).toBe(499);
    expect(productPromoDiscount(p, line({ qty: 4, unitPrice: 500 }), 2000)).toBe(998);
    // 2+1 za 1 grosz
    const p2 = { ...p, minQty: 2 };
    expect(productPromoDiscount(p2, line({ qty: 3, unitPrice: 500 }), 1500)).toBe(499);
    expect(productPromoDiscount(p2, line({ qty: 2, unitPrice: 500 }), 1000)).toBe(0);
  });

  it("dodatkowa sztuka procent taniej, za stałą cenę i kwota taniej", () => {
    // 2+1, dodatkowa -50%, cena 4 zł
    const pct = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "next_percent", value: 50 });
    expect(productPromoDiscount(pct, line({ qty: 3, unitPrice: 400 }), 1200)).toBe(200);
    expect(productPromoDiscount(pct, line({ qty: 4, unitPrice: 400 }), 1600)).toBe(200);
    expect(productPromoDiscount(pct, line({ qty: 6, unitPrice: 400 }), 2400)).toBe(400);

    // 2+1, dodatkowa za 1 zł, cena 5 zł
    const price = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "next_price", value: 100 });
    expect(productPromoDiscount(price, line({ qty: 3, unitPrice: 500 }), 1500)).toBe(400);
    expect(productPromoDiscount(price, line({ qty: 6, unitPrice: 500 }), 3000)).toBe(800);

    // 2+1, dodatkowa taniej o 1,50 zł, cena 5 zł
    const amt = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "next_amount", value: 150 });
    expect(productPromoDiscount(amt, line({ qty: 3, unitPrice: 500 }), 1500)).toBe(150);
    expect(productPromoDiscount(amt, line({ qty: 5, unitPrice: 500 }), 2500)).toBe(150);
  });

  it("nie działa dla produktów na wagę i nie przekracza wartości pozycji", () => {
    const p = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    expect(productPromoDiscount(p, line({ qty: 3, byWeight: true, unitPrice: 500 }), 1500)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 1, unitPrice: 500 }), 500)).toBe(0);
    // ogromna kwota rabatu na dodatkowej sztuce nie zrobi ceny ujemnej
    const big = promo({ productId: "p1", mode: "quantity", minQty: 1, discountType: "next_amount", value: 99999 });
    expect(productPromoDiscount(big, line({ qty: 2, unitPrice: 500 }), 1000)).toBe(500);
  });

  it("w koszyku i paragonie: 2+1 gratis przy 5 sztukach", () => {
    const lines = [line({ productId: "p1", qty: 5, unitPrice: 300 })];
    const p = promo({ id: "n1", name: "Czekolada 2+1 gratis", productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    const t = computeTotals(lines, [], [p]);
    expect(t.subtotal).toBe(1500);
    // 5 szt. = jedna pełna grupa 2+1 (1 darmowa) + 2 szt. w normalnej cenie
    expect(t.promotionDiscount).toBe(300);
    expect(t.total).toBe(1200);
    expect(t.lines[0].paidTotal).toBe(1200);
    expect(t.appliedPromotions).toEqual([{ id: "n1", name: "Czekolada 2+1 gratis", kind: "product", amount: 300 }]);
    // 6 szt. = dwie pełne grupy
    const six = computeTotals([line({ productId: "p1", qty: 6, unitPrice: 300 })], [], [p]);
    expect(six.promotionDiscount).toBe(600);
    expect(six.total).toBe(1200);
    // jak inne promocje: łączy się z promocją z kartą na pozostałą wartość
    const loy = promo({ id: "l1", kind: "loyalty", scope: "all", discountType: "percent", value: 10 });
    const withCard = computeTotals(lines, [], [p, loy], true);
    expect(withCard.promotionDiscount).toBe(420); // 300 + 10% z 1200
    expect(withCard.total).toBe(1080);
  });

  it("plakietka, opis i kategoria Przeceny dla kup N + 1", () => {
    const p = product({ id: "p1", price: 300 });
    const deal = promo({ id: "n1", name: "2+1 gratis", productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    const tile = tilePromo(p, [deal], 3);
    expect(tile?.badge).toBe("2+1 gratis");
    expect(tile?.newPrice).toBe(200);
    expect(tilePromo(p, [deal], 2)?.newPrice).toBeUndefined();
    expect(promoDescription(deal, [p], [])).toBe("Czekolada: kup 2, kolejna gratis");
    expect(promoDescription({ ...deal, discountType: "next_penny" }, [p], [])).toBe("Czekolada: kup 2, kolejna za 1 grosz");
    expect(promoDescription({ ...deal, discountType: "next_percent", value: 50 }, [p], [])).toBe("Czekolada: kup 2, kolejna taniej o 50%");
    expect(promoDescription({ ...deal, discountType: "next_price", value: 100 }, [p], [])).toContain("kolejna za 1,00 zł");
    expect(productsWithPromo([p], [deal]).has("p1")).toBe(true);
  });
});

describe("promocja „kup N + M” z dowolnym M (2+2, 3+3, 2+3, 4+2)", () => {
  it("2+2 gratis: pełne grupy po 4 sztuki, dwie dodatkowe sztuki gratis", () => {
    const p = promo({ productId: "p1", mode: "quantity", minQty: 2, extraQty: 2, discountType: "next_free", value: 0 });
    expect(productPromoDiscount(p, line({ qty: 3 }), 900)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 4 }), 1200)).toBe(600);
    expect(productPromoDiscount(p, line({ qty: 7 }), 2100)).toBe(600); // 1 grupa (2+2) + 3 normalne
    expect(productPromoDiscount(p, line({ qty: 8 }), 2400)).toBe(1200); // 2 grupy
  });

  it("3+3 gratis: 7 sztuk = 6 w grupie (3+3) i 1 normalna", () => {
    const p = promo({ productId: "p1", mode: "quantity", minQty: 3, extraQty: 3, discountType: "next_free", value: 0 });
    expect(productPromoDiscount(p, line({ qty: 5, unitPrice: 500 }), 2500)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 6, unitPrice: 500 }), 3000)).toBe(1500);
    expect(productPromoDiscount(p, line({ qty: 7, unitPrice: 500 }), 3500)).toBe(1500);
    expect(productPromoDiscount(p, line({ qty: 12, unitPrice: 500 }), 6000)).toBe(3000);
  });

  it("2+3 za 1 grosz: trzy dodatkowe sztuki po 1 groszu", () => {
    const p = promo({ productId: "p1", mode: "quantity", minQty: 2, extraQty: 3, discountType: "next_penny", value: 0 });
    expect(productPromoDiscount(p, line({ qty: 4, unitPrice: 500 }), 2000)).toBe(0);
    expect(productPromoDiscount(p, line({ qty: 5, unitPrice: 500 }), 2500)).toBe(1497); // 3 × (5,00 − 0,01)
    expect(productPromoDiscount(p, line({ qty: 10, unitPrice: 500 }), 5000)).toBe(2994);
  });

  it("3+3 procent taniej, 2+2 za stałą cenę, 4+2 kwota taniej", () => {
    const pct = promo({ productId: "p1", mode: "quantity", minQty: 3, extraQty: 3, discountType: "next_percent", value: 50 });
    expect(productPromoDiscount(pct, line({ qty: 5, unitPrice: 400 }), 2000)).toBe(0);
    expect(productPromoDiscount(pct, line({ qty: 6, unitPrice: 400 }), 2400)).toBe(600); // 3 × 2,00

    const price = promo({ productId: "p1", mode: "quantity", minQty: 2, extraQty: 2, discountType: "next_price", value: 100 });
    expect(productPromoDiscount(price, line({ qty: 4, unitPrice: 500 }), 2000)).toBe(800); // 2 × (5,00 − 1,00)
    expect(productPromoDiscount(price, line({ qty: 7, unitPrice: 500 }), 3500)).toBe(800);

    const amt = promo({ productId: "p1", mode: "quantity", minQty: 4, extraQty: 2, discountType: "next_amount", value: 150 });
    expect(productPromoDiscount(amt, line({ qty: 5, unitPrice: 500 }), 2500)).toBe(0);
    expect(productPromoDiscount(amt, line({ qty: 6, unitPrice: 500 }), 3000)).toBe(300); // 2 × 1,50
    expect(productPromoDiscount(amt, line({ qty: 12, unitPrice: 500 }), 6000)).toBe(600);
  });

  it("w koszyku i paragonie: 3+3 gratis przy 7 sztukach oraz 2+2 gratis", () => {
    const p = promo({ id: "n33", name: "Czekolada 3+3 gratis", productId: "p1", mode: "quantity", minQty: 3, extraQty: 3, discountType: "next_free", value: 0 });
    const t = computeTotals([line({ productId: "p1", qty: 7, unitPrice: 300 })], [], [p]);
    expect(t.subtotal).toBe(2100);
    expect(t.promotionDiscount).toBe(900); // 3 darmowe sztuki z grupy 3+3
    expect(t.total).toBe(1200);
    expect(t.lines[0].paidTotal).toBe(1200);
    expect(t.appliedPromotions).toEqual([{ id: "n33", name: "Czekolada 3+3 gratis", kind: "product", amount: 900 }]);

    const p22 = promo({ id: "n22", name: "Czekolada 2+2 gratis", productId: "p1", mode: "quantity", minQty: 2, extraQty: 2, discountType: "next_free", value: 0 });
    const t22 = computeTotals([line({ productId: "p1", qty: 5, unitPrice: 300 })], [], [p22]);
    expect(t22.promotionDiscount).toBe(600); // 2 darmowe z grupy 2+2, 1 szt. normalna
    expect(t22.total).toBe(900);
  });

  it("plakietka, opis i Przeceny dla N+M", () => {
    const p = product({ id: "p1", price: 300 });
    const deal = promo({ id: "n1", name: "3+3 gratis", productId: "p1", mode: "quantity", minQty: 3, extraQty: 3, discountType: "next_free", value: 0 });
    const tile = tilePromo(p, [deal], 6);
    expect(tile?.badge).toBe("3+3 gratis");
    expect(tile?.newPrice).toBe(150); // 3 × 3,00 zł za 6 szt.
    expect(tilePromo(p, [deal], 5)?.newPrice).toBeUndefined();
    expect(promoDescription(deal, [p], [])).toBe("Czekolada: kup 3, kolejne 3 gratis");

    const penny = promo({ id: "n2", name: "2+2 za 1 gr", productId: "p1", mode: "quantity", minQty: 2, extraQty: 2, discountType: "next_penny", value: 0 });
    expect(tilePromo(p, [penny], 4)?.badge).toBe("2+2 za 1 gr");
    expect(promoDescription(penny, [p], [])).toBe("Czekolada: kup 2, kolejne 2 za 1 grosz");
    expect(promoDescription({ ...penny, discountType: "next_percent", value: 50 }, [p], [])).toBe("Czekolada: kup 2, kolejne 2 taniej o 50%");
    expect(productsWithPromo([p], [deal]).has("p1")).toBe(true);
  });

  it("stare promocje 2+1 (bez extraQty) działają jak dotąd", () => {
    const old = promo({ productId: "p1", mode: "quantity", minQty: 2, discountType: "next_free", value: 0 });
    expect(old.extraQty).toBeUndefined();
    expect(productPromoDiscount(old, line({ qty: 3, unitPrice: 300 }), 900)).toBe(300);
    expect(productPromoDiscount(old, line({ qty: 6, unitPrice: 300 }), 1800)).toBe(600);
    const t = computeTotals([line({ productId: "p1", qty: 3, unitPrice: 300 })], [], [old]);
    expect(t.total).toBe(600);
  });
});

describe("kategoria Przeceny i opisy", () => {
  const products = [
    product({ id: "p1", name: "Czekolada", categoryId: "c1" }),
    product({ id: "p2", name: "Mleko", categoryId: "c2" }),
    product({ id: "p3", name: "Chleb", categoryId: "c3" }),
  ];

  it("lista przecen: promocja na artykuł i z kartą (produkt/kategoria/koszyk), bez wyłączonych i bez progu", () => {
    const promos = [
      promo({ id: "a", kind: "product", productId: "p1", active: true }),
      promo({ id: "b", kind: "product", productId: "p2", active: false }),
      promo({ id: "c", kind: "loyalty", scope: "category", categoryId: "c2" }),
      promo({ id: "d", kind: "cart", scope: "all", threshold: 1000 }),
    ];
    expect([...productsWithPromo(products, promos)].sort()).toEqual(["p1", "p2"]);
    const withAll = [...promos, promo({ id: "e", kind: "loyalty", scope: "all" })];
    expect(productsWithPromo(products, withAll).size).toBe(3);
  });

  it("krótki opis promocji po polsku", () => {
    const cats = [
      { id: "c1", storeId: "s1", name: "Słodycze", emoji: "🍫", color: "#fff", order: 0 },
      { id: "c2", storeId: "s1", name: "Nabiał", emoji: "🥛", color: "#fff", order: 1 },
    ];
    expect(promoDescription(promo({ kind: "product", productId: "p1", mode: "quantity", minQty: 3, discountType: "percent", value: 20 }), products, cats)).toContain("od 3 szt.");
    expect(promoDescription(promo({ kind: "cart", threshold: 5000, scope: "all", discountType: "amount", value: 200 }), products, cats)).toContain("Od 50,00 zł");
    expect(promoDescription(promo({ kind: "loyalty", scope: "category", categoryId: "c2", discountType: "percent", value: 10 }), products, cats)).toContain("Nabiał");
  });

  it("plakietka na kafelku pokazuje nową cenę", () => {
    const [p] = products;
    const info = tilePromo(p, [promo({ id: "a", kind: "product", productId: "p1", mode: "always", minQty: 1, discountType: "percent", value: 20 })], 1);
    expect(info?.newPrice).toBe(240);
    expect(info?.oldPrice).toBe(300);
    const bundle = tilePromo(p, [promo({ id: "b", kind: "product", productId: "p1", mode: "quantity", minQty: 2, discountType: "bundle_price", value: 500 })], 2);
    expect(bundle?.newPrice).toBe(250);
    const card = tilePromo(products[2], [promo({ id: "c", kind: "loyalty", scope: "category", categoryId: "c3", discountType: "percent", value: 10 })], 1);
    expect(card?.badge).toContain("z kartą");
    expect(card?.newPrice).toBe(270); // 10% z 3,00 zł
  });
});
