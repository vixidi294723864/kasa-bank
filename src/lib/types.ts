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
