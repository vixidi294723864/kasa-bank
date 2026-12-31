// Kontekst panelu kasy: dane sklepu i funkcje zapisu współdzielone przez zakładki.
import type { Dispatch, SetStateAction } from "react";
import type { Backend } from "@/lib/backend";
import type {
  Category,
  Coupon,
  Customer,
  Discount,
  Product,
  Promotion,
  Receipt,
  Refund,
  Staff,
  Store,
} from "@/lib/types";

export interface PosCtx {
  backend: Backend;
  store: Store;
  setStore: Dispatch<SetStateAction<Store>>;
  staff: Staff;
  staffList: Staff[];
  setStaffList: Dispatch<SetStateAction<Staff[]>>;
  categories: Category[];
  setCategories: Dispatch<SetStateAction<Category[]>>;
  products: Product[];
  setProducts: Dispatch<SetStateAction<Product[]>>;
  discounts: Discount[];
  setDiscounts: Dispatch<SetStateAction<Discount[]>>;
  promotions: Promotion[];
  setPromotions: Dispatch<SetStateAction<Promotion[]>>;
  customers: Customer[];
  setCustomers: Dispatch<SetStateAction<Customer[]>>;
  coupons: Coupon[];
  setCoupons: Dispatch<SetStateAction<Coupon[]>>;
  receipts: Receipt[];
  setReceipts: Dispatch<SetStateAction<Receipt[]>>;
  refunds: Refund[];
  setRefunds: Dispatch<SetStateAction<Refund[]>>;
  toast: (msg: string) => void;
}

export type PosTab =
  | "sprzedaz"
  | "historia"
  | "zwroty"
  | "produkty"
  | "promocje"
  | "auto"
  | "kupony"
  | "klienci"
  | "pracownicy"
  | "zmiana"
  | "place"
  | "wyplaty"
  | "raporty"
  | "karty"
  | "podatki"
  | "ustawienia";

export function canManageProducts(staff: Staff): boolean {
  return staff.role === "owner" || staff.role === "manager";
}

/** Promocje dodaje i zmienia menedżer oraz właściciel (nie sprzedawca). */
export function canManagePromotions(staff: Staff): boolean {
  return staff.role === "owner" || staff.role === "manager";
}

export function canSeeReports(staff: Staff): boolean {
  return staff.role === "owner" || staff.role === "viewer";
}

export function tabsForRole(role: Staff["role"]): { id: PosTab; label: string }[] {
  switch (role) {
    case "seller":
      return [
        { id: "sprzedaz", label: "Sprzedaż" },
        { id: "zmiana", label: "Zmiana" },
        { id: "historia", label: "Moje paragony" },
      ];
    case "manager":
      return [
        { id: "sprzedaz", label: "Sprzedaż" },
        { id: "zwroty", label: "Zwroty" },
        { id: "produkty", label: "Produkty" },
        { id: "promocje", label: "Promocje" },
        { id: "auto", label: "Auto promocje" },
        { id: "kupony", label: "Kupony" },
        { id: "klienci", label: "Użytkownicy programu" },
        { id: "zmiana", label: "Zmiana" },
        { id: "place", label: "Płace" },
        { id: "wyplaty", label: "Wypłaty" },
        { id: "podatki", label: "Podatki" },
        { id: "historia", label: "Paragony" },
      ];
    case "owner":
      return [
        { id: "sprzedaz", label: "Sprzedaż" },
        { id: "zwroty", label: "Zwroty" },
        { id: "produkty", label: "Produkty" },
        { id: "promocje", label: "Promocje" },
        { id: "auto", label: "Auto promocje" },
        { id: "kupony", label: "Kupony" },
        { id: "klienci", label: "Klienci" },
        { id: "pracownicy", label: "Pracownicy" },
        { id: "zmiana", label: "Zmiana" },
        { id: "place", label: "Płace" },
        { id: "wyplaty", label: "Wypłaty" },
        { id: "raporty", label: "Raporty" },
        { id: "karty", label: "Karty lojalnościowe" },
        { id: "podatki", label: "Podatki" },
        { id: "historia", label: "Paragony" },
        { id: "ustawienia", label: "Ustawienia" },
      ];
    case "viewer":
      return [{ id: "raporty", label: "Raporty" }];
  }
}
