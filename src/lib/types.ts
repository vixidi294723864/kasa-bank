// Typy danych używane w całej aplikacji.

export type VatRate = 23 | 8 | 5 | 0 | "zw";

export type Role = "owner" | "manager" | "seller" | "viewer";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Właściciel",
  manager: "Menedżer",
  seller: "Sprzedawca",
  viewer: "Podgląd raportów",
};

export const ROLE_DESCRIPTION: Record<Role, string> = {
  owner: "Wszystko: kasa, zwroty, produkty, pracownicy, klienci, raporty, karty lojalnościowe.",
  manager: "Kasa, zwroty, dodawanie i edycja produktów, rabaty niestandardowe, podgląd klientów.",
  seller: "Sprzedaż na kasie, rabaty z listy sklepu, paragon. Bez zwrotów i raportów.",
  viewer: "Tylko podgląd raportów sprzedaży. Bez dostępu do kasy.",
};

export const VAT_RATES: VatRate[] = [23, 8, 5, 0, "zw"];

export interface Store {
  id: string;
  name: string;
  address: string;
  login: string;
  passwordHash: string;
  blocked: boolean;
  createdAt: string;
  /** Procent kwoty zapłaconej, który klient dostaje jako punkty (np. 5 = 5%). */
  pointsPercent: number;
  /** Szerokość papieru termicznego w milimetrach. */
  paperWidth: 58 | 80;
  /** Licznik numerów paragonów. */
  receiptCounter: number;
}

export interface AdminAccount {
  id: string;
  login: string;
  passwordHash: string;
}

export interface Staff {
  id: string;
  storeId: string;
  name: string;
  role: Role;
  pinHash: string;
  createdAt: string;
  /** Kod kreskowy karty menedżera/właściciela (9 cyfr, zaczyna się od 8). Ma go tylko właściciel i menedżer. */
  cardCode?: string | null;
}

export interface Category {
  id: string;
  storeId: string;
  name: string;
  emoji: string;
  color: string;
  order: number;
}

export interface Product {
  id: string;
  storeId: string;
  name: string;
  /** Cena w groszach (dla produktów na wagę: cena za kilogram). */
  price: number;
  vat: VatRate;
  categoryId: string;
  image: string;
  byWeight: boolean;
  unit: "szt" | "kg";
  barcode: string | null;
}

export interface Discount {
  id: string;
  storeId: string;
  name: string;
  type: "percent" | "amount";
  /** Dla percent: procent (np. 10). Dla amount: kwota w groszach. */
  value: number;
}

export type PromotionKind = "product" | "cart" | "loyalty";
export type PromotionScope = "all" | "product" | "category" | "category_except";
export type PromotionDiscountType =
  | "percent"
  | "amount"
  | "amount_per_unit"
  | "bundle_price"
  /** Promocja „kup N + M” – dodatkowe M sztuk: gratis, za 1 grosz, procent taniej, za stałą cenę albo kwota taniej. */
  | "next_free"
  | "next_penny"
  | "next_percent"
  | "next_price"
  | "next_amount";

/**
 * Promocja sklepu (zakładka „Promocje” dla menedżera i właściciela).
 * - product: na artykuł (percent / amount_per_unit / bundle_price) albo „kup N + M”
 *   (next_free / next_penny / next_percent / next_price / next_amount; minQty = N, extraQty = M,
 *   pełna grupa ma N+M sztuk; stare promocje 2+1 mają extraQty = 1),
 * - cart: próg kwotowy koszyka (percent / amount), zakres: wszystkie / kategoria / wszystkie oprócz kategorii,
 * - loyalty: z kartą lojalnościową (percent / amount), zakres: cały koszyk / produkt / kategoria.
 */
export interface Promotion {
  id: string;
  storeId: string;
  name: string;
  kind: PromotionKind;
  active: boolean;
  productId?: string | null;
  mode?: "always" | "quantity";
  /** Liczba sztuk N (próg ilościowy, wielkość zestawu albo liczba sztuk w pełnej cenie w „kup N + M”). */
  minQty?: number;
  /** Liczba dodatkowych sztuk M w promocji „kup N + M” (domyślnie 1; np. 2+1 to N=2, M=1). */
  extraQty?: number;
  /** Próg zakupów w groszach (promocja na zakupy). */
  threshold?: number;
  scope?: PromotionScope;
  categoryId?: string | null;
  discountType: PromotionDiscountType;
  /** Procent (0-100) albo kwota w groszach (w zależności od discountType). */
  value: number;
}

export const PROMO_KIND_LABEL: Record<PromotionKind, string> = {
  product: "Na artykuł",
  cart: "Na zakupy",
  loyalty: "Z kartą lojalnościową",
};

export interface Customer {
  id: string;
  storeId: string;
  firstName: string;
  lastName: string;
  /** Numer identyfikatora – ciąg cyfr. Z niego powstaje kod kreskowy. */
  number: string;
  /** Saldo punktów. 1 punkt = 1 zł. */
  points: number;
  createdAt: string;
}

export interface ReceiptItem {
  productId: string;
  name: string;
  unitPrice: number;
  /** Ilość: sztuki albo kilogramy (dla produktów na wagę). */
  qty: number;
  byWeight: boolean;
  vat: VatRate;
  /** Wartość pozycji przed rabatem paragonowym (grosze). */
  total: number;
  /** Część rabatu paragonowego przypadająca na pozycję (grosze). */
  discountShare: number;
  /** Wartość pozycji po rabacie (grosze). */
  paidTotal: number;
  /** Ile już zwrócono (sztuki lub kg). */
  refundedQty: number;
}

export interface AppliedDiscount {
  key: string;
  name: string;
  type: "percent" | "amount";
  value: number;
}

export type PaymentMethod = "card" | "cash";

export interface Receipt {
  id: string;
  storeId: string;
  number: string;
  createdAt: string;
  staffId: string;
  staffName: string;
  customerId: string | null;
  customerName: string | null;
  customerNumber: string | null;
  items: ReceiptItem[];
  subtotal: number;
  discountTotal: number;
  discountLabel: string;
  /** Wykorzystane punkty (1 punkt = 1 zł). */
  pointsUsed: number;
  /** Kwota do zapłaty po odjęciu punktów (grosze). */
  total: number;
  payment: PaymentMethod;
  cashGiven: number;
  change: number;
  pointsEarned: number;
  refundedTotal: number;
}

export interface RefundItem {
  productId: string;
  name: string;
  qty: number;
  byWeight: boolean;
  amount: number;
}

export interface Refund {
  id: string;
  storeId: string;
  receiptId: string;
  receiptNumber: string;
  createdAt: string;
  staffId: string;
  staffName: string;
  customerId: string | null;
  customerName: string | null;
  items: RefundItem[];
  amount: number;
  method: "points" | "cash";
}

export interface VatSummaryRow {
  rate: VatRate;
  gross: number;
  vat: number;
  net: number;
}

export const VAT_LABEL: Record<string, string> = {
  "23": "23%",
  "8": "8%",
  "5": "5%",
  "0": "0%",
  zw: "zw.",
};
