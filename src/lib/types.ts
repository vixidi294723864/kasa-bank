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
  /** Ręczna (właściciel/menedżer) albo systemowa (automat). */
  source?: "manual" | "auto";
  /** Data i godzina wygaszenia (ISO). Brak/null = bez terminu. */
  expiresAt?: string | null;
  /** Maksymalna liczba użyć (paragonów, które skorzystały). Brak/null = bez limitu. */
  usageLimit?: number | null;
  /** Ile razy promocja została użyta na zapłaconym paragonie. */
  usageCount?: number;
  /** Dzień wygenerowania promocji systemowej (YYYY-MM-DD). */
  autoDay?: string | null;
  /** Tylko w pamięci (kupon „produkt za darmo / 1 grosz / 1 zł”): rabat obejmuje jedną sztukę, nie całą pozycję. */
  firstUnitOnly?: boolean;
}

export type AutoPromoType =
  | "next_free"
  | "next_penny"
  | "next_percent"
  | "next_price"
  | "next_amount"
  | "percent"
  | "amount_per_unit"
  | "bundle_price";

/** Ustawienia automatu promocji (właściciel, zakładka „Auto promocje”). */
export interface AutoPromoSettings {
  enabled: boolean;
  /** Ile nowych promocji system tworzy każdego dnia. */
  dailyCount: number;
  /** Maksymalny rabat procentowy (1-100). */
  maxPercent: number;
  /** Maksymalna kwota rabatu w groszach (0 = bez limitu kwoty). */
  maxAmount: number;
  /** Rodzaje promocji, które system może losować. */
  allowedTypes: AutoPromoType[];
  /** Zakres N (sztuki w pełnej cenie w „kup N + M” albo próg ilościowy). */
  minQtyMin: number;
  minQtyMax: number;
  /** Zakres M (dodatkowe sztuki w „kup N + M”). */
  extraQtyMin: number;
  extraQtyMax: number;
  /** Jak długo trwa promocja systemowa (dni; 0 = bez terminu). */
  durationDays: number;
  /** Maksymalna liczba skorzystań (0 = bez limitu). */
  maxUses: number;
  excludedCategoryIds: string[];
  excludedProductIds: string[];
  /** Ostatni dzień, za który automat uzupełnił promocje (YYYY-MM-DD). */
  lastRunDay: string | null;
}

export type CouponType =
  | "percent"
  | "amount"
  | "bundle_price"
  | "next_free"
  | "free_product"
  | "penny_product"
  | "zloty_product";

export type CouponStatus = "active" | "used" | "cancelled";
export type CouponEffectiveStatus = "active" | "used" | "expired" | "cancelled";

/** Kupon lojalnościowy dla konkretnego klienta. */
export interface Coupon {
  id: string;
  storeId: string;
  customerId: string;
  name: string;
  type: CouponType;
  /** Dla percent: procent (0-100). Dla amount: grosze. Dla bundle_price: cena zestawu w groszach. */
  value: number;
  /** Produkt objęty kuponem (dla percent/amount opcjonalny – brak = cały koszyk). */
  productId: string | null;
  minQty?: number;
  extraQty?: number;
  status: CouponStatus;
  createdAt: string;
  expiresAt: string | null;
  usedAt: string | null;
  usedReceiptId?: string | null;
  source: "manual" | "auto";
  autoDay?: string | null;
}

/** Ustawienia automatycznego przydziału kuponów (właściciel, zakładka „Kupony”). */
export interface CouponSettings {
  enabled: boolean;
  /** Ile kuponów dziennie system przydziela losowym klientom. */
  dailyCount: number;
  allowedTypes: CouponType[];
  maxPercent: number;
  /** Maksymalna kwota rabatu w groszach (0 = bez limitu kwoty). */
  maxAmount: number;
  /** Ważność kuponu w dniach (null = bez terminu). */
  validityDays: number | null;
  lastRunDay: string | null;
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
  /** Czy karta lojalnościowa jest powiązana z kontem bankowym. */
  bankLinked?: boolean;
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

export type PaymentMethod = "card" | "cash" | "bank";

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
  method: "points" | "cash" | "bank" | "cardpay";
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

/* ------------------------------ zmiana i praca ------------------------------ */

export interface WorkSegment {
  start: string;
  end: string | null;
}

export interface WorkBreak {
  start: string;
  end: string | null;
}

/** Praca jednego pracownika w ramach zmiany (odcinki pracy i przerwy). */
export interface ShiftWorkEntry {
  staffId: string;
  staffName: string;
  role: Role;
  segments: WorkSegment[];
  breaks: WorkBreak[];
  ended: boolean;
  endedAt?: string | null;
}

/** Wiersz pracownika w raporcie zmiany (godziny można poprawić przed oddaniem raportu). */
export interface ShiftStaffReport {
  staffId: string;
  staffName: string;
  role: Role;
  /** Wyliczony czas pracy (bez przerw) w milisekundach. */
  workMs: number;
  /** Czas przerw w milisekundach. */
  breakMs: number;
  /** Liczba przerw. */
  breaks: number;
  /** Godziny w raporcie (zwykłe + nadgodziny; domyślnie z workMs; menedżer może poprawić). */
  hours: number;
  /** Godziny zwykłe (do dziennego limitu). */
  regularHours: number;
  /** Godziny nadgodzin (ponad dzienny limit, w ramach zleconych nadgodzin). */
  overtimeHours: number;
  /** Godziny ponad limit bez zleconych nadgodzin (nie liczą się do pracy). */
  skippedHours: number;
}

export type ShiftReportStatus = "draft" | "submitted" | "approved" | "rejected";

/** Raport zmiany (zapisany przy zamykaniu zmiany; menedżer oddaje, właściciel zatwierdza/odrzuca). */
export interface ShiftReport {
  staff: ShiftStaffReport[];
  totalHours: number;
  totalWorkMs: number;
  totalBreakMs: number;
  receiptsCount: number;
  /** Suma zapłaconych paragonów (grosze). */
  salesTotal: number;
  salesCash: number;
  salesCard: number;
  refundsCount: number;
  refundsTotal: number;
  discountsTotal: number;
  couponsUsed: number;
  note: string;
  status: ShiftReportStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectReason: string | null;
  /** Termin sprawdzenia przez właściciela (oddanie + 3 dni). */
  dueAt: string | null;
}

/** Zmiana (otwierana przez menedżera/właściciela). W tym samym czasie otwarta jest najwyżej jedna. */
export interface Shift {
  id: string;
  storeId: string;
  openedAt: string;
  openedById: string;
  openedByName: string;
  closedAt: string | null;
  closedById?: string | null;
  closedByName?: string | null;
  work: ShiftWorkEntry[];
  report: ShiftReport | null;
}

/** Stawki godzinowe ról (grosze za godzinę). Jedna stawka dla wszystkich kasjerów i jedna dla wszystkich menedżerów. */
export interface RolePayRates {
  seller: number;
  manager: number;
}

/** Ustawienia pracy i płac (właściciel): przerwy, praca w odcinkach, dzienny limit, nadgodziny i stawki ról. */
export interface WorkSettings {
  /** Maksymalna liczba przerw na zmianę (0 = brak przerw). */
  maxBreaksPerShift: number;
  /** Maksymalny łączny czas przerw na zmianę w minutach (0 = brak przerw). */
  maxBreakMinutes: number;
  /** Czy praca może być rozbita na kilka odcinków w ciągu zmiany. */
  splitWorkEnabled: boolean;
  /** Dzienny limit godzin pracy na osobę w minutach (0 = bez limitu). */
  dailyMaxMinutes: number;
  /** Mnożnik nadgodzin w procentach (np. 150 = 1,5× stawki zwykłej). */
  overtimeMultiplierPercent: number;
  /** Wspólna tygodniowa pula nadgodzin dla wszystkich pracowników w minutach (0 = brak nadgodzin). */
  weeklyOvertimePoolMinutes: number;
  /** Stawki godzinowe ról (grosze za godzinę). */
  roleRates: RolePayRates;
}

/** Status zlecenia nadgodzin: oczekuje na decyzję pracownika, zaakceptowane, zaakceptowane automatycznie po 24 h, odrzucone. */
export type OvertimeGrantStatus = "pending" | "accepted" | "auto_accepted" | "rejected";

/** Zlecenie nadgodzin dla pracownika na konkretny dzień (z wspólnej tygodniowej puli). */
export interface OvertimeGrant {
  id: string;
  storeId: string;
  staffId: string;
  /** Dzień, którego dotyczą nadgodziny (YYYY-MM-DD, czas lokalny). */
  day: string;
  minutes: number;
  grantedById: string;
  grantedByName: string;
  createdAt: string;
  /** Status akceptacji przez pracownika (brak = stary wpis, traktowany jak zaakceptowany). */
  status?: OvertimeGrantStatus;
  decidedAt?: string | null;
}

/** Stawka godzinowa pracownika (grosze za godzinę; stara tabela – stawki są teraz ustalane dla roli). */
export interface PayRate {
  id: string;
  storeId: string;
  staffId: string;
  hourlyRate: number;
  updatedAt: string;
}

export type PayBonusKind = "bonus" | "allowance" | "penalty";

/** Premia, dodatek albo kara finansowa do wypłaty pracownika (kwota dodatnia w groszach; kara jest odejmowana). */
export interface PayBonus {
  id: string;
  storeId: string;
  staffId: string;
  name: string;
  amount: number;
  kind: PayBonusKind;
  createdAt: string;
}
