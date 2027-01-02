import { buildInitialState } from "./initial";
// Logika banku: typy, zegar banku, ocena zdolności kredytowej i operacje na stanie (bez UI i sieci).
// Kwoty w groszach. Cały stan jest zapisywany w Supabase (tabela bank_records).

export type Role = "client" | "teller" | "manager" | "admin";

export interface Client {
  id: string;
  name: string;
  email: string;
  password: string;
  pin: string;
  phone: string;
  /** Powiązanie z pracownikiem sklepu z kasy (jeśli konto założono automatycznie). */
  kasaStaffId?: string;
  kasaStoreId?: string;
  kasaRole?: string;
}

export interface BankStaff {
  id: string;
  name: string;
  role: "teller" | "manager";
  pin: string;
  accountId: string;
  clientId?: string;
}

export interface BankAdmin {
  id: string;
  name: string;
  login: string;
  password: string;
}

export type AccountOwnerType = "client" | "store" | "bank" | "tax" | "staff";
export type AccountStatus = "active" | "blocked" | "closed";
export type Currency = "PLN" | "EUR" | "USD" | "GBP";
export const CURRENCIES: Currency[] = ["PLN", "EUR", "USD", "GBP"];
export const CURRENCY_LABEL: Record<Currency, string> = { PLN: "zł", EUR: "EUR", USD: "USD", GBP: "GBP" };

export interface Account {
  id: string;
  ownerId: string;
  ownerType: AccountOwnerType;
  kind: "personal" | "business" | "savings";
  name: string;
  number: string;
  balance: number;
  status: AccountStatus;
  createdAt: string;
  /** Subkonto: id konta nadrzędnego (konto firmowe). */
  parentId: string | null;
  /** Dzienny limit obciążeń (null = brak limitu). */
  dailyLimit: number | null;
  /** Waluta rachunku (brak = PLN dla rachunków historycznych). */
  currency?: Currency;
  /** Skumulowana kwota wpłat, która pokryła saldo ujemne. */
  negativeCovered?: number;
  /** Oprocentowanie miesięczne konta oszczędnościowego (procent). */
  savingsRatePercent?: number;
  /** Data ostatniego naliczenia odsetek konta oszczędnościowego. */
  savingsLastInterestAt?: string;
}

export interface Tariff {
  id: string;
  version: number;
  effectiveFrom: string;
  createdAt: string;
  createdBy: string;
  cardFeePercent: number;
  transferFee: number;
  fxFeePercent: number;
  atmFee: number;
  monthlyFee: number;
  note: string;
  status: "draft" | "active" | "withdrawn";
}

export interface ProductOffer {
  id: string;
  kind: "deposit" | "loan";
  name: string;
  currency: Currency;
  months: number;
  minAmount: number;
  ratePercent: number;
  status: "active" | "withdrawn";
  version: number;
  effectiveFrom: string;
  createdAt: string;
  createdBy: string;
}

export interface ExchangeRecord {
  id: string;
  clientId: string;
  fromAccountId: string;
  toAccountId: string;
  fromCurrency: Currency;
  toCurrency: Currency;
  amount: number;
  rate: number;
  fee: number;
  received: number;
  day: string;
  createdAt: string;
}

export interface CardSale {
  id: string;
  receiptId: string;
  storeId: string;
  gross: number;
  fee: number;
  net: number;
  day: string;
  createdAt: string;
  refunded?: number;
  feeRefunded?: number;
}

export interface CardReport {
  id: string;
  storeId: string;
  day: string;
  gross: number;
  fee: number;
  net: number;
  count: number;
  createdAt: string;
}

export interface ExchangeInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  expectedDay?: string;
  expectedRate?: number;
}

export interface TariffInput {
  effectiveFrom?: string;
  cardFeePercent?: number;
  transferFee?: number;
  fxFeePercent?: number;
  atmFee?: number;
  monthlyFee?: number;
  note?: string;
}

export interface OfferInput {
  id?: string;
  kind: "deposit" | "loan";
  name: string;
  currency?: Currency;
  months: number;
  minAmount: number;
  ratePercent: number;
  activate?: boolean;
  effectiveFrom?: string;
}

export interface CashSettlement {
  id: string;
  storeId: string;
  day: string;
  cashIn: number;
  refunds: number;
  amount: number;
  gross?: number;
  vat?: number;
  tax?: number;
  net?: number;
  receiptIds?: string[];
  refundIds?: string[];
  manual?: boolean;
  status: "settled" | "discrepancy";
  note: string;
  txId: string | null;
  createdAt: string;
}

export interface CashPoint {
  id: string;
  kind: "vault" | "branch" | "atm";
  name: string;
  balance: number;
  active: boolean;
}

export interface FeeRecord {
  id: string;
  accountId: string;
  month: string;
  amount: number;
  status: "charged" | "skipped";
  note: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  clientId: string;
  kind: string;
  title: string;
  body: string;
  ref?: string;
  day: string;
  createdAt: string;
  read: boolean;
}

export interface Recipient {
  id: string;
  clientId: string;
  name: string;
  accountNumber: string;
  currency: Currency;
  favorite: boolean;
  templateAmount: number | null;
  templateTitle: string;
  createdAt: string;
}

export interface Budget {
  id: string;
  clientId: string;
  category: string;
  currency: Currency;
  amount: number;
  createdAt: string;
}

export interface Complaint {
  id: string;
  clientId: string;
  txId: string;
  category: string;
  description: string;
  status: "submitted" | "in_review" | "awaiting_decision" | "accepted" | "rejected" | "refunded";
  workerId: string;
  managerId: string;
  decisionReason: string;
  refundAmount: number;
  refundedTotal: number;
  refundTxId: string | null;
  refundExecution: "none" | "pending" | "done";
  history: { at: string; by: string; status: string; note: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface ServiceTicket {
  id: string;
  number: number;
  clientId: string;
  category: string;
  subject: string;
  description: string;
  process: string;
  status: "new" | "assigned" | "in_progress" | "waiting" | "resolved" | "cancelled";
  assignedTo: string;
  createdAt: string;
  updatedAt: string;
  history: { at: string; by: string; status: string; note: string }[];
}

export interface AuditEntry {
  id: string;
  at: string;
  bankAt: string;
  actorId: string;
  actorRole: string;
  action: string;
  target: string;
  result: string;
  reason: string;
  ref: string;
}

export interface TellerShift {
  id: string;
  tellerId: string;
  tellerName: string;
  openedAt: string;
  openingBalance: number;
  cashIn: number;
  cashOut: number;
  expectedBalance: number;
  countedBalance: number | null;
  difference: number;
  note: string;
  status: "open" | "closed";
  closedAt: string | null;
  managerApproved: boolean;
}

export interface BankCard {
  id: string;
  accountId: string;
  clientId: string;
  number: string;
  barcode: string;
  pin: string;
  limitSingle: number;
  limitDaily: number;
  active: boolean;
  virtual: boolean;
  createdAt: string;
  spentToday: number;
  spentDay: string;
  /** Tymczasowe zamrożenie przez klienta (odwracalne). */
  frozen?: boolean;
  onlineEnabled?: boolean;
  foreignEnabled?: boolean;
  atmEnabled?: boolean;
  atmLimitSingle?: number;
  atmLimitDaily?: number;
  atmSpentToday?: number;
  atmSpentDay?: string;
  blockedReason?: string;
}

export type TxType =
  | "transfer_out"
  | "transfer_in"
  | "code_pay"
  | "code_receive"
  | "card_fee"
  | "card_fee_refund"
  | "exchange_out"
  | "exchange_in"
  | "cash_settlement"
  | "cash_deposit"
  | "cash_withdraw"
  | "loan_disbursement"
  | "loan_installment"
  | "loan_repay"
  | "loan_default"
  | "loan_forgive"
  | "deposit_open"
  | "deposit_close"
  | "interest"
  | "salary"
  | "tax"
  | "invoice_pay"
  | "invoice_receive"
  | "standing"
  | "scheduled"
  | "fee"
  | "atm_withdraw"
  | "atm_deposit"
  | "complaint_refund";

export const TX_LABEL: Record<TxType, string> = {
  transfer_out: "Przelew wychodzący",
  transfer_in: "Przelew przychodzący",
  code_pay: "Płatność kartą / kodem",
  code_receive: "Wpływ z płatności",
  card_fee: "Prowizja kartowa",
  card_fee_refund: "Zwrot prowizji kartowej",
  fee: "Opłata z taryfy",
  atm_withdraw: "Wypłata z bankomatu",
  atm_deposit: "Wpłata w bankomacie",
  complaint_refund: "Zwrot z reklamacji",
  exchange_out: "Wymiana walut – sprzedaż",
  exchange_in: "Wymiana walut – kupno",
  cash_settlement: "Wpłata gotówkowa – rozliczenie kasy",
  cash_deposit: "Wpłata gotówkowa",
  cash_withdraw: "Wypłata gotówkowa",
  loan_disbursement: "Wypłata kredytu",
  loan_installment: "Rata kredytu",
  loan_repay: "Wcześniejsza spłata",
  loan_default: "Przejście na saldo ujemne",
  loan_forgive: "Umorzenie kredytu",
  deposit_open: "Otwarcie lokaty",
  deposit_close: "Zamknięcie lokaty",
  interest: "Odsetki z konta oszczędnościowego",
  salary: "Wynagrodzenie",
  tax: "Podatek",
  invoice_pay: "Płatność faktury",
  invoice_receive: "Wpływ za fakturę",
  standing: "Zlecenie stałe",
  scheduled: "Zlecenie przelewu",
};

export interface Tx {
  id: string;
  accountId: string;
  type: TxType;
  amount: number;
  title: string;
  counterparty: string;
  createdAt: string;
  status: "done";
  /** Opcjonalna kategoria wydatku (metadane, nie zmienia księgowania). */
  category?: string;
  /** Odwołanie do źródła (paragon, sprawa, transakcja). */
  ref?: string;
  /** Metadane przewalutowania przelewu. */
  fromCurrency?: Currency;
  toCurrency?: Currency;
  sourceAmount?: number;
  targetAmount?: number;
  fxRate?: number;
}

export interface PayCode {
  id: string;
  clientId: string;
  accountId: string;
  code: string;
  amount: number;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  status: "active" | "used" | "expired";
}

export interface Deposit {
  id: string;
  clientId: string;
  accountId: string;
  amount: number;
  ratePercent: number;
  months: number;
  openedAt: string;
  closesAt: string;
  status: "active" | "closed" | "broken";
  closedAt: string | null;
  interestPaid: number;
  offerId?: string;
  offerVersion?: number;
}

export type LoanKind = "loan" | "credit" | "mortgage";

export const LOAN_LABEL: Record<LoanKind, string> = {
  loan: "Pożyczka",
  credit: "Kredyt",
  mortgage: "Kredyt hipoteczny",
};

export type EmploymentType = "uop" | "contract" | "self" | "none";
export type MaritalStatus = "single" | "married" | "divorced" | "widowed";

export const EMPLOYMENT_LABEL: Record<EmploymentType, string> = {
  uop: "Umowa o pracę",
  contract: "Umowa zlecenie / B2B",
  self: "Działalność gospodarcza",
  none: "Brak zatrudnienia",
};

export const MARITAL_LABEL: Record<MaritalStatus, string> = {
  single: "Panna / kawaler",
  married: "Małżeństwo",
  divorced: "Rozwiedziony/a",
  widowed: "Wdowa / wdowiec",
};

export interface Installment {
  no: number;
  dueDate: string;
  principal: number;
  interest: number;
  total: number;
  status: "planned" | "paid" | "overdue";
  paidAt: string | null;
  paidAmount: number;
  /** Kara za zaległą ratę (naliczona raz). */
  penalty?: number;
  penaltyCharged?: boolean;
}

export interface Loan {
  id: string;
  clientId: string;
  accountId: string;
  kind: LoanKind;
  amount: number;
  /** Waluta kredytu (brak = PLN dla kredytów historycznych). */
  currency?: Currency;
  /** Oprocentowanie po decyzji menedżera (obowiązuje). */
  ratePercent: number;
  /** Oprocentowanie wnioskowane przez pracownika / klienta. */
  requestedRatePercent: number;
  months: number;
  purpose: string;
  monthlyIncome: number;
  otherObligations: number;
  maritalStatus: MaritalStatus;
  age: number;
  dependents: number;
  employmentType: EmploymentType;
  employmentYears: number;
  assetsValue: number;
  status: "pending" | "approved" | "rejected" | "paid" | "defaulted" | "forgiven";
  rejectReason: string;
  createdBy: string;
  createdAt: string;
  decidedBy: string;
  decidedAt: string | null;
  disbursedAt: string | null;
  rateChanged: boolean;
  installments: Installment[];
  offerId?: string;
  offerVersion?: number;
  /** Czy kredyt przeszedł na saldo ujemne po terminie ostatniej raty. */
  defaulted?: boolean;
  defaultedAt?: string | null;
  defaultedAmount?: number;
  /** Czy kredyt został umorzony. */
  forgiven?: boolean;
  forgivenAt?: string | null;
  forgivenBy?: string;
  forgivenReason?: string;
  forgivenAmount?: number;
}

export type TaxKind = "VAT" | "PIT" | "ZUS";

export interface TaxBill {
  id: string;
  kind: TaxKind;
  period: string;
  amount: number;
  note: string;
  status: "due" | "paid";
  paidAt: string | null;
}

export interface SalaryOrder {
  id: string;
  staffId: string;
  amount: number;
  title: string;
  createdAt: string;
  paidAt: string;
}

export interface PayoutItem {
  staffId: string;
  name: string;
  amount: number;
  status: "paid" | "no_account" | "error";
  message: string;
}

export interface PayoutOrder {
  kasaBatchId?: string;
  id: string;
  source: "kasa";
  createdAt: string;
  period: string;
  status: "paid" | "partial" | "failed";
  items: PayoutItem[];
}

export interface KasaLink {
  staffId: string;
  staffName: string;
  storeId: string;
  role: string;
  clientId: string;
  accountId: string;
}

export interface LoyaltyLink {
  id: string;
  storeId: string;
  loyaltyCardNumber: string;
  bankAccountId: string;
  bankCardId: string;
  clientId: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  accountId: string;
  number: string;
  contractor: string;
  contractorNumber: string;
  amountNet: number;
  vatRate: number;
  amountGross: number;
  dueDate: string;
  status: "unpaid" | "paid";
  createdAt: string;
  paidAt: string | null;
}

export interface ScheduledTransfer {
  id: string;
  accountId: string;
  toNumber: string;
  amount: number;
  title: string;
  dueDate: string;
  status: "planned" | "done" | "failed" | "cancelled";
  note: string;
  createdAt: string;
}

export interface StandingOrder {
  id: string;
  accountId: string;
  toNumber: string;
  amount: number;
  title: string;
  nextDate: string;
  active: boolean;
  createdAt: string;
}

export interface BankClock {
  /** Data banku w chwili ostatniego zapisu. */
  at: string;
  /** Prawdziwy czas w chwili ostatniego zapisu. */
  realAt: string;
  /** Tempo: ile sekund banku płynie w 1 sekundę prawdziwą (0 = zegar stoi). */
  speed: number;
}

export interface CheckoutOrder {
  storeId: string;
  amount: number;
  status: "paid" | "declined" | "cancelled";
  method?: "card" | "code" | "cardpay";
  receiptId?: string;
  originalAccountId?: string;
  loyaltyCardNumber?: string;
}

export interface CardpayRefund {
  id: string;
  receiptId: string;
  amount: number;
  accountId: string;
  createdAt: string;
}

export interface SavingsRequest {
  id: string;
  clientId: string;
  sourceAccountId: string;
  status: "pending" | "approved" | "rejected";
  createdBy: string;
  createdAt: string;
  decidedBy: string;
  decidedAt: string | null;
  rejectReason: string;
  ratePercent: number;
  savingsAccountId?: string;
}

export interface SavingsCloseRequest {
  id: string;
  clientId: string;
  savingsAccountId: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  createdBy: string;
  createdAt: string;
  decidedBy: string;
  decidedAt: string | null;
  rejectReason: string;
}

export interface BankState {
  version: number;
  admin: BankAdmin;
  clients: Client[];
  staff: BankStaff[];
  accounts: Account[];
  cards: BankCard[];
  txs: Tx[];
  codes: PayCode[];
  deposits: Deposit[];
  loans: Loan[];
  savingsRequests: SavingsRequest[];
  savingsCloseRequests: SavingsCloseRequest[];
  taxes: TaxBill[];
  salaries: SalaryOrder[];
  kasaLinks: KasaLink[];
  loyaltyLinks: LoyaltyLink[];
  payoutOrders: PayoutOrder[];
  checkoutOrders?: Record<string, CheckoutOrder>;
  cardpayRefunds?: CardpayRefund[];
  invoices: Invoice[];
  scheduled: ScheduledTransfer[];
  standing: StandingOrder[];
  tariffs?: Tariff[];
  offers?: ProductOffer[];
  exchanges?: ExchangeRecord[];
  cardSales?: CardSale[];
  cardReports?: CardReport[];
  cashSettlements?: CashSettlement[];
  cashPoints?: CashPoint[];
  fees?: FeeRecord[];
  notifications?: Notification[];
  recipients?: Recipient[];
  budgets?: Budget[];
  complaints?: Complaint[];
  serviceTickets?: ServiceTicket[];
  auditLog?: AuditEntry[];
  tellerShifts?: TellerShift[];
  clock: BankClock;
  seq: number;
  /** Procent kary za zaległą ratę (domyślnie 10). */
  loanPenaltyPercent?: number;
}

/* ------------------------------ zegar banku ------------------------------ */

/** Aktualna data banku (czas symulowany). */
export function bankNow(state: BankState, realNow: Date = new Date()): Date {
  const c = state.clock;
  const base = Date.parse(c.at);
  const last = Date.parse(c.realAt);
  const speed = c.speed > 0 ? c.speed : 0;
  const elapsed = Math.max(0, realNow.getTime() - last);
  return new Date(base + elapsed * speed);
}

/** Zapisuje bieżący czas symulowany jako punkt startowy (przed zmianą tempa lub przewinięciem). */
export function materializeClock(state: BankState, realNow: Date = new Date()): void {
  const now = bankNow(state, realNow);
  state.clock = { at: now.toISOString(), realAt: realNow.toISOString(), speed: state.clock.speed };
}

export function setClockSpeed(state: BankState, speed: number, realNow: Date = new Date()): void {
  materializeClock(state, realNow);
  const s = Number(speed);
  if (!Number.isFinite(s) || s < 0 || s > 86400 * 30) throw new Error("Tempo zegara musi być od 0 do 2592000.");
  state.clock.speed = s;
}

export function advanceClock(state: BankState, ms: number, realNow: Date = new Date()): void {
  materializeClock(state, realNow);
  const next = Date.parse(state.clock.at) + Math.round(ms);
  state.clock.at = new Date(next).toISOString();
}

export const SPEED_LABEL = (speed: number): string => {
  if (speed <= 0) return "zatrzymany";
  if (speed === 1) return "czas rzeczywisty";
  if (speed < 60) return `×${speed}`;
  if (speed < 3600) return `${Math.round(speed / 60)} min/s`;
  if (speed < 86400) return `${Math.round(speed / 3600)} godz./s`;
  return `${Math.round(speed / 86400)} dni/s`;
};

/* ------------------------------ pomocnicze ------------------------------ */

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function monthKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
}

export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime());
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + months);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, last));
  return r;
}

function nid(state: BankState, prefix: string): string {
  state.seq += 1;
  return `${prefix}_${state.seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function digits(n: number): string {
  return String(Math.max(0, Math.round(n)));
}

function newAccountNumber(state: BankState): string {
  state.seq += 1;
  const body = String(900000000000 + (state.seq % 99999999999)).padStart(12, "0").slice(-12);
  return `1210200001${body}${String(state.seq % 10000).padStart(4, "0")}`;
}

function newCardNumber(state: BankState): string {
  state.seq += 1;
  return `5160${String(700000000000 + (state.seq * 7919) % 99999999999).padStart(12, "0").slice(-12)}`;
}

export function ean13(prefix: string): string {
  let base = prefix.replace(/\D/g, "");
  base = (base + "000000000000").slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
}

function newBarcode(state: BankState): string {
  state.seq += 1;
  return ean13(`5901${String((state.seq * 104729) % 99999999).padStart(8, "0")}`);
}

function addTx(state: BankState, tx: Omit<Tx, "id" | "status">): void {
  state.txs.unshift({ ...tx, id: nid(state, "tx"), status: "done" });
}

export function accountByNumber(state: BankState, number: string): Account | undefined {
  const clean = String(number ?? "").replace(/\D/g, "");
  return state.accounts.find((a) => a.number === clean);
}

export function storeAccount(state: BankState): Account {
  const acc = state.accounts.find((a) => a.ownerType === "store");
  if (!acc) throw new Error("Brak konta firmowego sklepu.");
  return acc;
}

export function bankOperatingAccount(state: BankState): Account {
  const acc = state.accounts.find((a) => a.ownerType === "bank");
  if (!acc) throw new Error("Brak rachunku operacyjnego banku.");
  return acc;
}

export function taxAccount(state: BankState): Account {
  const acc = state.accounts.find((a) => a.ownerType === "tax");
  if (!acc) throw new Error("Brak konta Urzędu Skarbowego.");
  return acc;
}

/** Konta widoczne dla klienta: własne + konto firmowe sklepu (gdy klient jest właścicielem sklepu w kasie). */
export function clientAccounts(state: BankState, client: Client): Account[] {
  const own = state.accounts.filter((a) => a.ownerType === "client" && a.ownerId === client.id && a.status !== "closed");
  if (client.kasaRole === "owner" && client.kasaStoreId) {
    const store = state.accounts.filter((a) => a.ownerType === "store" && a.ownerId === client.kasaStoreId);
    return [...own, ...store];
  }
  return own;
}

export function canUseAccountForClient(state: BankState, client: Client, accountId: string): Account {
  const acc = clientAccounts(state, client).find((a) => a.id === accountId);
  if (!acc) throw new Error("Nie masz dostępu do tego konta.");
  return acc;
}

function assertActive(acc: Account): void {
  if (acc.status === "blocked") throw new Error(`Konto „${acc.name}” jest zablokowane.`);
  if (acc.status === "closed") throw new Error(`Konto „${acc.name}” jest zamknięte.`);
}

/* ------------------------------ logowanie ------------------------------ */

export function loginClient(state: BankState, email: string, password: string): Client {
  const e = String(email ?? "").trim().toLowerCase();
  const c = state.clients.find((x) => x.email.toLowerCase() === e && x.password === password);
  if (!c) throw new Error("Błędny e-mail lub hasło.");
  return c;
}

export function loginClientPin(state: BankState, pin: string): Client {
  const c = state.clients.find((x) => x.pin === String(pin ?? "").trim());
  if (!c) throw new Error("Błędny PIN klienta.");
  return c;
}

export function loginStaff(state: BankState, pin: string): BankStaff {
  const s = state.staff.find((x) => x.pin === String(pin ?? "").trim());
  if (!s) throw new Error("Błędny PIN pracownika banku.");
  return s;
}

export function loginAdmin(state: BankState, login: string, password: string): BankAdmin {
  const l = String(login ?? "").trim().toLowerCase();
  if (l !== state.admin.login.toLowerCase() || password !== state.admin.password) throw new Error("Błędny login lub hasło administratora.");
  return state.admin;
}

/* ------------------------------ przelewy ------------------------------ */

function outgoingToday(state: BankState, accountId: string, today: string): number {
  return state.txs
    .filter((t) => t.accountId === accountId && t.amount < 0 && dayKey(new Date(t.createdAt)) === today)
    .reduce((s, t) => s + Math.abs(t.amount), 0);
}

export function transfer(
  state: BankState,
  input: { fromAccountId: string; toNumber: string; amount: number; title: string; targetAmount?: number; toAmount?: number; receivedAmount?: number; amountTo?: number; rate?: number; fxRate?: number; exchangeRate?: number; convert?: boolean },
  now: Date = new Date(),
): string {
  const from = state.accounts.find((a) => a.id === input.fromAccountId);
  if (!from) throw new Error("Nie znaleziono konta źródłowego.");
  assertActive(from);
  if (from.kind === "savings") throw new Error("Z konta oszczędnościowego nie można robić przelewów wychodzących.");
  const to = accountByNumber(state, input.toNumber);
  if (!to) throw new Error("Nie znaleziono konta o podanym numerze.");
  if (to.id === from.id) throw new Error("Nie można przelać na to samo konto.");
  assertActive(to);
  const fromCurrency = from.currency ?? "PLN";
  const toCurrency = to.currency ?? "PLN";
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę przelewu.");
  const tariff = activeTariff(state, now);
  const fee = fromCurrency === "PLN" ? Math.round(Number(tariff.transferFee) || 0) : 0;
  if (amount + fee > from.balance) throw new Error(`Brak środków. Na koncie jest ${(from.balance / 100).toFixed(2)} ${fromCurrency}.`);
  if (from.dailyLimit !== null) {
    const used = outgoingToday(state, from.id, dayKey(now));
    if (used + amount > from.dailyLimit) {
      throw new Error(`Przekroczony dzienny limit obciążeń konta (${(from.dailyLimit / 100).toFixed(2)} ${fromCurrency}, wykorzystano ${(used / 100).toFixed(2)} ${fromCurrency}).`);
    }
  }
  const title = String(input.title ?? "").trim().slice(0, 80) || "Przelew";
  const at = now.toISOString();
  // Przewalutowanie tylko przy różnych walutach i jawnej kwocie docelowej.
  let targetAmount = amount;
  let rate = 1;
  const requestedTarget = input.targetAmount ?? input.toAmount ?? input.receivedAmount ?? input.amountTo;
  if (fromCurrency !== toCurrency) {
    if (requestedTarget !== undefined) {
      targetAmount = Math.round(Number(requestedTarget));
      if (!Number.isFinite(targetAmount) || targetAmount <= 0) throw new Error("Podaj poprawną kwotę docelową przelewu.");
      rate = input.rate ?? input.fxRate ?? input.exchangeRate ?? (targetAmount / amount);
      if (input.rate !== undefined || input.fxRate !== undefined || input.exchangeRate !== undefined) {
        rate = Number(input.rate ?? input.fxRate ?? input.exchangeRate);
        if (!Number.isFinite(rate) || rate <= 0) throw new Error("Podaj poprawny kurs wymiany.");
      }
    } else if (input.convert || input.rate !== undefined || input.fxRate !== undefined || input.exchangeRate !== undefined) {
      rate = input.rate ?? input.fxRate ?? input.exchangeRate ?? fxRate(fromCurrency, toCurrency, now);
      rate = Number(rate);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("Podaj poprawny kurs wymiany.");
      targetAmount = Math.round(amount * rate);
    } else {
      throw new Error("Przelew w różnych walutach wymaga jawnej kwoty docelowej albo kursu wymiany.");
    }
  } else {
    targetAmount = amount;
    rate = 1;
  }
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) throw new Error("Podaj poprawną kwotę przelewu.");
  from.balance -= amount + fee;
  const prevTo = to.balance;
  to.balance += targetAmount;
  if (prevTo < 0) {
    to.negativeCovered = (to.negativeCovered ?? 0) + Math.min(targetAmount, -prevTo);
  }
  addTx(state, { accountId: from.id, type: "transfer_out", amount: -amount, title, counterparty: `${to.name} · ${to.number}`, createdAt: at, fromCurrency, toCurrency, sourceAmount: amount, targetAmount, fxRate: rate });
  addTx(state, { accountId: to.id, type: "transfer_in", amount: targetAmount, title, counterparty: `${from.name} · ${from.number}`, createdAt: at, fromCurrency, toCurrency, sourceAmount: amount, targetAmount, fxRate: rate });
  if (fee > 0) {
    const bankAcc = bankOperatingAccount(state);
    bankAcc.balance += fee;
    addTx(state, { accountId: from.id, type: "fee", amount: -fee, title: `Opłata za przelew (taryfa v${tariff.version})`, counterparty: "BankSawrk", createdAt: at });
    addTx(state, { accountId: bankAcc.id, type: "fee", amount: fee, title: `Opłata za przelew – ${from.name}`, counterparty: from.name, createdAt: at });
    notify(state, from.ownerId, `fee:${from.id}:${dayKey(now)}`, { kind: "fee", title: "Pobrano opłatę za przelew", body: `${(fee / 100).toFixed(2)} ${fromCurrency} · taryfa v${tariff.version}`, ref: from.id, day: dayKey(now), now });
  }
  const outLabel = fromCurrency === toCurrency ? `${(amount / 100).toFixed(2)} ${fromCurrency}` : `${(amount / 100).toFixed(2)} ${fromCurrency} → ${(targetAmount / 100).toFixed(2)} ${toCurrency}`;
  notify(state, from.ownerId, `transfer:out:${from.id}:${state.seq}`, { kind: "transaction", title: "Przelew wychodzący", body: `${outLabel} do ${to.name}`, ref: from.id, day: dayKey(now), now });
  notify(state, to.ownerId, `transfer:in:${to.id}:${state.seq}`, { kind: "transaction", title: "Przelew przychodzący", body: `${outLabel} od ${from.name}`, ref: to.id, day: dayKey(now), now });
  checkLowBalance(state, now);
  if (amount >= 1000000) {
    const owner = state.clients.find((c) => c.id === from.ownerId);
    if (owner) notify(state, owner.id, `unusual:${from.id}:${now.toISOString().slice(0, 10)}`, { kind: "warning", title: "Nietypowe zdarzenie", body: `Duża kwota przelewu: ${(amount / 100).toFixed(2)} ${fromCurrency}`, ref: "transfer", day: warsawDay(now), now });
  }
  if (fromCurrency === toCurrency) {
    return `Przelew natychmiastowy ${(amount / 100).toFixed(2)} ${fromCurrency} wykonany${fee > 0 ? ` (opłata ${(fee / 100).toFixed(2)} ${fromCurrency})` : ""}.`;
  }
  return `Przelew natychmiastowy ${(amount / 100).toFixed(2)} ${fromCurrency} → ${(targetAmount / 100).toFixed(2)} ${toCurrency} wykonany (kurs ${rate.toFixed(4)})${fee > 0 ? ` (opłata ${(fee / 100).toFixed(2)} ${fromCurrency})` : ""}.`;
}

/* ------------------------------ płatność kodem ------------------------------ */

export function generateCode(
  state: BankState,
  input: { clientId: string; accountId: string; amount: number },
  now: Date = new Date(),
): PayCode {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  assertActive(acc);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę płatności.");
  if (amount > acc.balance) throw new Error("Brak środków na koncie na tę płatność.");
  for (const c of state.codes) {
    if (c.clientId === input.clientId && c.status === "active") c.status = "expired";
  }
  let code = "";
  for (let i = 0; i < 30; i += 1) {
    const candidate = String(Math.floor(100000 + Math.random() * 900000));
    if (!state.codes.some((c) => c.status === "active" && c.code === candidate)) {
      code = candidate;
      break;
    }
  }
  if (!code) throw new Error("Nie udało się wygenerować kodu. Spróbuj ponownie.");
  const pc: PayCode = {
    id: nid(state, "kod"),
    clientId: input.clientId,
    accountId: acc.id,
    code,
    amount,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    usedAt: null,
    status: "active",
  };
  state.codes.unshift(pc);
  return pc;
}

export function payCode(
  state: BankState,
  input: { code: string; pin: string; merchantNumber?: string; title?: string },
  now: Date = new Date(),
  verifyPin = (stored: string, pin: string) => stored === pin,
): string {
  const code = String(input.code ?? "").replace(/\D/g, "");
  const pc = state.codes.find((c) => c.code === code);
  if (!pc) throw new Error("Nie znaleziono kodu. Sprawdź 6 cyfr.");
  if (pc.status === "used") throw new Error("Ten kod został już użyty. Kod jest jednorazowy.");
  if (pc.status === "expired" || Date.parse(pc.expiresAt) <= now.getTime()) {
    pc.status = "expired";
    throw new Error("Kod wygasł. Wygeneruj nowy kod w banku.");
  }
  const client = state.clients.find((c) => c.id === pc.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  if (!verifyPin(client.pin, String(input.pin ?? "").trim())) throw new Error("Błędny PIN. Płatność odrzucona.");
  const acc = state.accounts.find((a) => a.id === pc.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  assertActive(acc);
  if (acc.kind === "savings") throw new Error("Z konta oszczędnościowego nie można płacić kodem.");
  if (pc.amount > acc.balance) throw new Error("Brak środków na koncie.");
  const merchant = input.merchantNumber ? accountByNumber(state, input.merchantNumber) : storeAccount(state);
  if (!merchant) throw new Error("Nie znaleziono konta odbiorcy.");
  assertActive(merchant);
  if (merchant.id === acc.id) throw new Error("Nie można zapłacić samemu sobie.");
  const at = now.toISOString();
  acc.balance -= pc.amount;
  merchant.balance += pc.amount;
  pc.status = "used";
  pc.usedAt = at;
  notify(state, pc.clientId, `codepay:${pc.id}:${warsawDay(now)}`, { kind: "transaction", title: "Płatność kodem bankowym", body: `${(pc.amount / 100).toFixed(2)} zł`, ref: pc.id, day: warsawDay(now), now });
  checkLowBalance(state, now);
  const title = (input.title || `Płatność kodem ${pc.code}`).slice(0, 80);
  addTx(state, { accountId: acc.id, type: "code_pay", amount: -pc.amount, title, counterparty: merchant.name, createdAt: at });
  addTx(state, { accountId: merchant.id, type: "code_receive", amount: pc.amount, title, counterparty: `${client.name} · ${acc.number}`, createdAt: at });
  return `Zapłacono ${(pc.amount / 100).toFixed(2)} zł kodem.`;
}

/* ------------------------------ płatność kartą (kasa) ------------------------------ */

export function payByCard(
  state: BankState,
  input: { cardNumber?: string; barcode?: string; pin?: string; amount: number; title?: string; receiptId?: string; channel?: "pos" | "online"; foreign?: boolean },
  now: Date = new Date(),
  verifyPin = (stored: string, pin: string) => stored === pin,
  isCardReady = (_pin: string) => true,
): { message: string; clientName: string; amount: number } {
  const num = String(input.cardNumber ?? "").replace(/\D/g, "");
  const bar = String(input.barcode ?? "").replace(/\D/g, "");
  if (!num && !bar) throw new Error("Podaj numer karty albo zeskanuj kod kreskowy karty.");
  const card = state.cards.find((c) => (num && c.number === num) || (bar && c.barcode === bar));
  if (!card) throw new Error("Nie znaleziono karty w banku.");
  if (!card.active || !isCardReady(card.pin)) throw new Error("Karta jest zablokowana lub wymaga wymiany PIN-u.");
  if (card.frozen) throw new Error("Karta jest tymczasowo zamrożona.");
  const channel = input.channel ?? "pos";
  if (channel !== "pos" && channel !== "online") throw new Error("Nieznany kanał transakcji karty.");
  if (channel === "online" && card.onlineEnabled === false) throw new Error("Płatności internetowe są wyłączone dla tej karty.");
  if (input.foreign === true && card.foreignEnabled === false) throw new Error("Płatności zagraniczne są wyłączone dla tej karty.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota płatności.");
  if (amount > card.limitSingle) throw new Error(`Kwota przekracza limit pojedynczej płatności karty (${(card.limitSingle / 100).toFixed(2)} zł).`);
  const today = dayKey(now);
  const spent = card.spentDay === today ? card.spentToday : 0;
  if (spent + amount > card.limitDaily) throw new Error(`Kwota przekracza dzienny limit karty (${(card.limitDaily / 100).toFixed(2)} zł, wykorzystano ${(spent / 100).toFixed(2)} zł).`);
  if (amount >= 5000) {
    if (!/^\d{4}$/.test(String(input.pin ?? ""))) throw new Error("Podaj 4-cyfrowy PIN karty (wymagany przy kwocie od 50 zł).");
    if (!verifyPin(card.pin, String(input.pin))) throw new Error("Błędny PIN karty.");
  }
  const acc = state.accounts.find((a) => a.id === card.accountId);
  if (!acc) throw new Error("Nie znaleziono konta karty.");
  assertActive(acc);
  if (acc.kind === "savings") throw new Error("Z konta oszczędnościowego nie można płacić kartą.");
  if (amount > acc.balance) throw new Error("Brak środków na koncie klienta.");
  const client = state.clients.find((c) => c.id === card.clientId);
  const merchant = storeAccount(state);
  assertActive(merchant);
  if (merchant.id === acc.id) throw new Error("Nie można zapłacić samemu sobie.");
  const at = now.toISOString();
  const title = (input.title || "Zakup w sklepie").slice(0, 80);
  const tariff = activeTariff(state, now);
  const fee = tariff.cardFeePercent > 0 ? Math.round((amount * tariff.cardFeePercent) / 100) : 0;
  const net = amount - fee;
  acc.balance -= amount;
  merchant.balance += net;
  if (fee > 0) {
    const bankAcc = bankOperatingAccount(state);
    bankAcc.balance += fee;
    addTx(state, { accountId: bankAcc.id, type: "card_fee", amount: fee, title: `Prowizja kartowa ${tariff.cardFeePercent}% · ${input.receiptId ?? title}`, counterparty: merchant.name, createdAt: at });
  }
  card.spentDay = today;
  card.spentToday = spent + amount;
  addTx(state, { accountId: acc.id, type: "code_pay", amount: -amount, title, counterparty: merchant.name, createdAt: at });
  addTx(state, { accountId: merchant.id, type: "code_receive", amount: net, title, counterparty: `${client?.name ?? acc.name} · ${acc.number}`, createdAt: at });
  (state.cardSales ??= []).unshift({
    id: nid(state, "cs"),
    receiptId: String(input.receiptId ?? "").slice(0, 120),
    storeId: merchant.ownerId,
    gross: amount,
    fee,
    net,
    day: warsawDay(now),
    createdAt: at,
  });
  notify(state, card.clientId, `cardsale:${input.receiptId ?? nid(state, "cs")}:${warsawDay(now)}`, { kind: "transaction", title: "Płatność kartą", body: `${(amount / 100).toFixed(2)} zł`, ref: String(input.receiptId ?? ""), day: warsawDay(now), now });
  checkLowBalance(state, now);
  return { message: `Zapłacono kartą ${(amount / 100).toFixed(2)} zł.`, clientName: client?.name ?? acc.name, amount };
}

/* ------------------------------ lojalnosc sklep-bank ------------------------------ */

export function verifyBankCard(
  state: BankState,
  input: { cardNumber?: string; barcode?: string; pin?: string },
  now: Date = new Date(),
  verifyPin = (stored: string, pin: string) => stored === pin,
): { accountId: string; clientId: string; cardId: string; clientName: string } {
  const num = String(input.cardNumber ?? "").replace(/\D/g, "");
  const bar = String(input.barcode ?? "").replace(/\D/g, "");
  if (!num && !bar) throw new Error("Podaj numer karty albo zeskanuj kod kreskowy karty.");
  const card = state.cards.find((c) => (num && c.number === num) || (bar && c.barcode === bar));
  if (!card) throw new Error("Nie znaleziono karty w banku.");
  if (!card.active) throw new Error("Karta jest zablokowana lub wymaga wymiany PIN-u.");
  if (card.frozen) throw new Error("Karta jest tymczasowo zamrożona.");
  if (!/^\d{4}$/.test(String(input.pin ?? ""))) throw new Error("Podaj 4-cyfrowy PIN karty.");
  if (!verifyPin(card.pin, String(input.pin))) throw new Error("Błędny PIN karty.");
  const acc = state.accounts.find((a) => a.id === card.accountId);
  if (!acc) throw new Error("Nie znaleziono konta karty.");
  assertActive(acc);
  const client = state.clients.find((c) => c.id === card.clientId);
  return { accountId: acc.id, clientId: card.clientId, cardId: card.id, clientName: client?.name ?? acc.name };
}

export const verifyLoyaltyCard = verifyBankCard;

export function linkLoyaltyCard(
  state: BankState,
  input: { storeId: string; loyaltyCardNumber: string; cardNumber?: string; barcode?: string; pin?: string; managerId?: string },
  now: Date = new Date(),
  verifyPin = (stored: string, pin: string) => stored === pin,
): string {
  const loyaltyCardNumber = String(input.loyaltyCardNumber ?? "").trim();
  if (!loyaltyCardNumber) throw new Error("Podaj numer karty lojalnościowej.");
  const verified = verifyBankCard(state, input, now, verifyPin);
  const storeId = String(input.storeId ?? "").trim();
  const existing = state.loyaltyLinks.find((l) => l.loyaltyCardNumber === loyaltyCardNumber);
  if (existing) {
    existing.bankAccountId = verified.accountId;
    existing.bankCardId = verified.cardId;
    existing.clientId = verified.clientId;
    existing.storeId = storeId || existing.storeId;
  } else {
    state.loyaltyLinks.unshift({
      id: nid(state, "loy"),
      storeId,
      loyaltyCardNumber,
      bankAccountId: verified.accountId,
      bankCardId: verified.cardId,
      clientId: verified.clientId,
      createdAt: now.toISOString(),
    });
  }
  audit(state, { actorId: input.managerId ?? "manager", actorRole: "manager", action: "loyalty_link", target: loyaltyCardNumber, result: "ok", reason: "Powiązano kartę lojalnościową z kontem bankowym.", ref: verified.accountId, now });
  return `Karta lojalnościowa ${loyaltyCardNumber} została powiązana z kontem ${verified.clientName}.`;
}

export function unlinkLoyaltyCard(
  state: BankState,
  input: { storeId?: string; loyaltyCardNumber: string; managerId?: string },
  now: Date = new Date(),
): string {
  const loyaltyCardNumber = String(input.loyaltyCardNumber ?? "").trim();
  const idx = state.loyaltyLinks.findIndex((l) => l.loyaltyCardNumber === loyaltyCardNumber);
  if (idx < 0) throw new Error("Nie znaleziono powiązania karty lojalnościowej.");
  state.loyaltyLinks.splice(idx, 1);
  audit(state, { actorId: input.managerId ?? "manager", actorRole: "manager", action: "loyalty_unlink", target: loyaltyCardNumber, result: "ok", reason: "Zdjęto powiązanie karty lojalnościowej.", now });
  return `Powiązanie karty lojalnościowej ${loyaltyCardNumber} zostało zdjęte.`;
}

export function payByLoyalty(
  state: BankState,
  input: { loyaltyCardNumber: string; amount: number; title?: string; receiptId?: string },
  now: Date = new Date(),
): { message: string; clientName: string; amount: number } {
  const loyaltyCardNumber = String(input.loyaltyCardNumber ?? "").trim();
  const link = state.loyaltyLinks.find((l) => l.loyaltyCardNumber === loyaltyCardNumber);
  if (!link) throw new Error("Brak powiązania karty lojalnościowej z kontem bankowym.");
  const acc = state.accounts.find((a) => a.id === link.bankAccountId);
  if (!acc) throw new Error("Nie znaleziono konta powiązanego z kartą.");
  assertActive(acc);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota płatności.");
  if (amount > acc.balance) throw new Error("Brak środków na koncie klienta.");
  const client = state.clients.find((c) => c.id === link.clientId);
  const merchant = storeAccount(state);
  assertActive(merchant);
  if (merchant.id === acc.id) throw new Error("Nie można zapłacić samemu sobie.");
  const at = now.toISOString();
  const title = (input.title || "Zakup w sklepie").slice(0, 80);
  acc.balance -= amount;
  merchant.balance += amount;
  addTx(state, { accountId: acc.id, type: "code_pay", amount: -amount, title, counterparty: merchant.name, createdAt: at });
  addTx(state, { accountId: merchant.id, type: "code_receive", amount, title, counterparty: `${client?.name ?? acc.name} · ${acc.number}`, createdAt: at });
  audit(state, { actorId: "kasa", actorRole: "kasa", action: "loyalty_pay", target: loyaltyCardNumber, result: "ok", reason: title, ref: String(input.receiptId ?? ""), now });
  return { message: `Zapłacono kartą lojalnościową ${(amount / 100).toFixed(2)} zł.`, clientName: client?.name ?? acc.name, amount };
}

export function refundByLoyalty(
  state: BankState,
  input: { loyaltyCardNumber: string; amount: number; title?: string; receiptId?: string },
  now: Date = new Date(),
): { message: string; amount: number } {
  const loyaltyCardNumber = String(input.loyaltyCardNumber ?? "").trim();
  const link = state.loyaltyLinks.find((l) => l.loyaltyCardNumber === loyaltyCardNumber);
  if (!link) throw new Error("Brak powiązania karty lojalnościowej z kontem bankowym.");
  const acc = state.accounts.find((a) => a.id === link.bankAccountId);
  if (!acc) throw new Error("Nie znaleziono konta powiązanego z kartą.");
  assertActive(acc);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota zwrotu.");
  const merchant = storeAccount(state);
  assertActive(merchant);
  if (amount > merchant.balance) throw new Error("Brak środków na koncie firmowym sklepu.");
  const at = now.toISOString();
  const title = (input.title || "Zwrot w sklepie").slice(0, 80);
  merchant.balance -= amount;
  acc.balance += amount;
  addTx(state, { accountId: merchant.id, type: "code_pay", amount: -amount, title, counterparty: `${acc.name} · ${acc.number}`, createdAt: at });
  addTx(state, { accountId: acc.id, type: "code_receive", amount, title, counterparty: merchant.name, createdAt: at });
  audit(state, { actorId: "kasa", actorRole: "kasa", action: "loyalty_refund", target: loyaltyCardNumber, result: "ok", reason: title, ref: String(input.receiptId ?? ""), now });
  return { message: `Zwrócono ${(amount / 100).toFixed(2)} zł na konto powiązane z kartą lojalnościową.`, amount };
}

export function cardpayInfo(
  state: BankState,
  input: { receiptId: string },
): { cardpay: boolean; amount?: number; refunded?: number; accountId?: string } {
  const receiptId = String(input.receiptId ?? "");
  const order = Object.values(state.checkoutOrders ?? {}).find(
    (o) => o.receiptId === receiptId && o.method === "cardpay" && o.status === "paid",
  );
  if (!order || !order.originalAccountId) return { cardpay: false };
  const refunded = (state.cardpayRefunds ?? [])
    .filter((r) => r.receiptId === receiptId)
    .reduce((sum, r) => sum + r.amount, 0);
  return { cardpay: true, amount: order.amount, refunded, accountId: order.originalAccountId };
}

export function refundCardPay(
  state: BankState,
  input: { receiptId: string; amount: number; title?: string },
  now: Date = new Date(),
): { message: string; amount: number; accountId: string } {
  const receiptId = String(input.receiptId ?? "");
  const order = Object.values(state.checkoutOrders ?? {}).find(
    (o) => o.receiptId === receiptId && o.method === "cardpay" && o.status === "paid",
  );
  if (!order || !order.originalAccountId) throw new Error("Ten paragon nie został opłacony CardPay.");
  const accountId = order.originalAccountId;
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) throw new Error("Nie znaleziono pierwotnego rachunku CardPay.");
  assertActive(acc);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota zwrotu.");
  const already = (state.cardpayRefunds ?? [])
    .filter((r) => r.receiptId === receiptId)
    .reduce((sum, r) => sum + r.amount, 0);
  if (already + amount > order.amount) throw new Error("Zwrot przekracza kwotę opłaconą CardPay.");
  const merchant = storeAccount(state);
  assertActive(merchant);
  if (amount > merchant.balance) throw new Error("Brak środków na koncie firmowym sklepu.");
  const at = now.toISOString();
  const title = (input.title || "Zwrot CardPay w sklepie").slice(0, 80);
  merchant.balance -= amount;
  acc.balance += amount;
  addTx(state, { accountId: merchant.id, type: "code_pay", amount: -amount, title, counterparty: `${acc.name} · ${acc.number}`, createdAt: at });
  addTx(state, { accountId: acc.id, type: "code_receive", amount, title, counterparty: merchant.name, createdAt: at });
  audit(state, { actorId: "kasa", actorRole: "kasa", action: "cardpay_refund", target: receiptId, result: "ok", reason: title, ref: receiptId, now });
  (state.cardpayRefunds ??= []).unshift({ id: "cpr_" + now.getTime().toString(36) + "_" + (state.cardpayRefunds?.length ?? 0), receiptId, amount, accountId, createdAt: at });
  return { message: `Zwrócono ${(amount / 100).toFixed(2)} zł na pierwotny rachunek CardPay.`, amount, accountId };
}

// Aliasy dla testów i API.
export function loyaltyLinkStatus(state: BankState, input: { loyaltyCardNumber: string }): { linked: boolean; accountId?: string; clientId?: string } {
  const link = state.loyaltyLinks.find((l) => l.loyaltyCardNumber === String(input.loyaltyCardNumber ?? "").trim());
  if (!link) return { linked: false };
  return { linked: true, accountId: link.bankAccountId, clientId: link.clientId };
}

export const verifyLoyaltyBankCard = verifyBankCard;
export const createLoyaltyLink = linkLoyaltyCard;
export const removeLoyaltyLink = unlinkLoyaltyCard;
export const chargeLoyalty = payByLoyalty;
export const refundLoyaltyCard = refundByLoyalty;

/* ------------------------------ lokaty ------------------------------ */

export const DEPOSIT_RATES: { months: number; ratePercent: number }[] = [
  { months: 3, ratePercent: 4 },
  { months: 6, ratePercent: 5 },
  { months: 12, ratePercent: 6.5 },
  { months: 24, ratePercent: 7 },
];

export const LOAN_RATES: Record<LoanKind, number> = { loan: 9.5, credit: 8, mortgage: 6.5 };

export function depositInterest(d: Deposit, now: Date = new Date()): number {
  const start = Date.parse(d.openedAt);
  const end = Math.min(now.getTime(), Date.parse(d.closesAt));
  const days = Math.max(0, Math.floor((end - start) / 86400000));
  return Math.round((d.amount * (d.ratePercent / 100) * days) / 365);
}

export function openDeposit(
  state: BankState,
  input: { clientId: string; accountId: string; amount: number; months: number; offerId?: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  assertActive(acc);
  let offer: { months: number; ratePercent: number; minAmount?: number; id?: string; version?: number } | undefined;
  if (input.offerId) {
    const o = latestActiveOffer(state, (x) => x.id === String(input.offerId) && x.kind === "deposit", now);
    if (!o) throw new Error("Wybrana oferta lokaty nie jest aktywna.");
    offer = { months: o.months, ratePercent: o.ratePercent, minAmount: o.minAmount, id: o.id, version: o.version };
  } else {
    offer = activeDepositOffer(state, input.months, now) ?? DEPOSIT_RATES.find((o) => o.months === input.months);
  }
  if (!offer) throw new Error("Wybierz dostępny okres lokaty.");

  const amount = Math.round(Number(input.amount));
  const min = "minAmount" in offer ? Number(offer.minAmount) : 10000;
  if (!Number.isFinite(amount) || amount < min) throw new Error(`Minimalna kwota lokaty to ${(min / 100).toFixed(2)} zł.`);
  if (amount > acc.balance) throw new Error("Brak środków na koncie.");
  acc.balance -= amount;
  const bankAcc = bankOperatingAccount(state);
  bankAcc.balance += amount;
  const dep: Deposit = {
    id: nid(state, "lok"),
    clientId: input.clientId,
    accountId: acc.id,
    amount,
    ratePercent: offer.ratePercent,
    months: offer.months,
    openedAt: now.toISOString(),
    closesAt: addMonths(now, offer.months).toISOString(),
    status: "active",
    closedAt: null,
    interestPaid: 0,
    offerId: "id" in offer ? String(offer.id) : undefined,
    offerVersion: "version" in offer ? Number(offer.version) : undefined,
  };
  state.deposits.unshift(dep);
  addTx(state, { accountId: acc.id, type: "deposit_open", amount: -amount, title: `Lokata ${offer.months} mies. (${offer.ratePercent}%)`, counterparty: "BankSawrk", createdAt: now.toISOString() });
  return `Lokata otwarta: ${(amount / 100).toFixed(2)} zł na ${offer.months} mies. (${offer.ratePercent}% w skali roku).`;
}

export function closeDeposit(
  state: BankState,
  input: { depositId: string; breakEarly: boolean },
  now: Date = new Date(),
): string {
  const d = state.deposits.find((x) => x.id === input.depositId);
  if (!d) throw new Error("Nie znaleziono lokaty.");
  if (d.status !== "active") throw new Error("Ta lokata jest już zamknięta.");
  const acc = state.accounts.find((a) => a.id === d.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  const matured = now.getTime() >= Date.parse(d.closesAt);
  let interest = 0;
  if (!input.breakEarly) {
    if (!matured) throw new Error("Lokata jeszcze nie dojrzała. Wybierz zerwanie, aby zamknąć ją wcześniej.");
    interest = depositInterest(d, new Date(Date.parse(d.closesAt)));
  } else {
    const start = Date.parse(d.openedAt);
    const days = Math.max(0, Math.floor((now.getTime() - start) / 86400000));
    interest = Math.round((d.amount * (d.ratePercent / 100) * days) / 365 / 2);
  }
  const payout = d.amount + interest;
  const bankAcc = bankOperatingAccount(state);
  if (bankAcc.balance < payout) throw new Error("Brak środków na rachunku operacyjnym banku.");
  bankAcc.balance -= payout;
  acc.balance += payout;
  d.status = input.breakEarly && !matured ? "broken" : "closed";
  d.closedAt = now.toISOString();
  d.interestPaid = interest;
  addTx(state, {
    accountId: acc.id,
    type: "deposit_close",
    amount: payout,
    title: `${matured ? "Zamknięcie lokaty" : "Zerwanie lokaty"}${interest > 0 ? ` (odsetki ${(interest / 100).toFixed(2)} zł)` : ""}`,
    counterparty: "BankSawrk",
    createdAt: now.toISOString(),
  });
  return `Lokata zamknięta. Na konto wróciło ${(payout / 100).toFixed(2)} zł (odsetki ${(interest / 100).toFixed(2)} zł).`;
}

/* ------------------------------ kredyty ------------------------------ */

export function buildSchedule(amount: number, ratePercent: number, months: number, start: Date): Installment[] {
  const r = ratePercent / 100 / 12;
  const annuity = r === 0 || months <= 0 ? amount / months : (amount * r) / (1 - Math.pow(1 + r, -months));
  const list: Installment[] = [];
  let left = amount;
  for (let i = 1; i <= months; i += 1) {
    const interest = Math.round(left * r);
    let principal = Math.round(annuity - interest);
    if (i === months) principal = left;
    if (principal > left) principal = left;
    if (principal < 0) principal = 0;
    left -= principal;
    list.push({ no: i, dueDate: addMonths(start, i).toISOString(), principal, interest, total: principal + interest, status: "planned", paidAt: null, paidAmount: 0 });
  }
  return list;
}

export interface LoanAssessment {
  monthlyInstallment: number;
  dtiPercent: number;
  affordabilityPercent: number;
  riskPercent: number;
  rating: "A" | "B" | "C" | "D";
  recommendation: string;
  tone: "good" | "warn" | "bad";
}

export interface LoanAssessmentInput {
  amount: number;
  ratePercent: number;
  months: number;
  monthlyIncome: number;
  otherObligations: number;
  age: number;
  dependents: number;
  employmentType: EmploymentType;
  employmentYears: number;
  assetsValue: number;
}

/** Ocena zdolności kredytowej: wskaźnik spłacalności (100% − DTI), ryzyko, ocena i rekomendacja. */
export function assessLoan(input: LoanAssessmentInput): LoanAssessment {
  const amount = Math.max(0, Math.round(input.amount));
  const months = Math.max(1, Math.round(input.months));
  const rate = Math.max(0, Number(input.ratePercent) || 0);
  const schedule = buildSchedule(amount, rate, months, new Date());
  const monthlyInstallment = schedule[0]?.total ?? 0;
  const income = Math.max(0, Math.round(input.monthlyIncome));
  const obligations = Math.max(0, Math.round(input.otherObligations));
  const dti = income > 0 ? Math.round(((monthlyInstallment + obligations) / income) * 100) : 140;
  const dtiPercent = Math.max(0, Math.min(200, dti));
  const affordabilityPercent = Math.max(0, 100 - dtiPercent);

  let risk = 0;
  const age = Number(input.age) || 0;
  if (age < 22) risk += 15;
  else if (age < 26) risk += 8;
  if (age > 60) risk += 15;
  if (age > 70) risk += 20;
  if (input.dependents >= 2) risk += 8;
  if (input.dependents >= 4) risk += 8;
  risk += input.employmentType === "uop" ? 0 : input.employmentType === "self" ? 15 : input.employmentType === "contract" ? 10 : 30;
  if (input.employmentYears < 1) risk += 15;
  else if (input.employmentYears < 3) risk += 7;
  if (income > 0 && obligations > income * 0.3) risk += 10;
  if (income > 0 && amount > income * 60) risk += 15;
  if (input.assetsValue > 0 && input.assetsValue >= amount * 0.3) risk -= 10;
  if (dtiPercent > 60) risk += 30;
  else if (dtiPercent > 45) risk += 20;
  else if (dtiPercent > 30) risk += 10;
  const riskPercent = Math.max(0, Math.min(100, risk));

  const rating: LoanAssessment["rating"] = riskPercent <= 20 ? "A" : riskPercent <= 40 ? "B" : riskPercent <= 60 ? "C" : "D";
  let recommendation = "";
  let tone: LoanAssessment["tone"] = "warn";
  if (income <= 0) {
    recommendation = "Brak dochodu – rekomendacja: odrzucić.";
    tone = "bad";
  } else if (dtiPercent <= 35 && riskPercent <= 30) {
    recommendation = "Niska szansa problemów ze spłatą – rekomendacja: zatwierdzić.";
    tone = "good";
  } else if (dtiPercent <= 50 && riskPercent <= 55) {
    recommendation = "Podwyższone ryzyko – rozważ niższą kwotę, dłuższy okres lub wyższe oprocentowanie.";
    tone = "warn";
  } else {
    recommendation = "Wysokie ryzyko / za duże obciążenie – rekomendacja: odrzucić.";
    tone = "bad";
  }
  return { monthlyInstallment, dtiPercent, affordabilityPercent, riskPercent, rating, recommendation, tone };
}

export function assessLoanFor(loan: Loan): LoanAssessment {
  return assessLoan({
    amount: loan.amount,
    ratePercent: loan.ratePercent,
    months: loan.months,
    monthlyIncome: loan.monthlyIncome,
    otherObligations: loan.otherObligations,
    age: loan.age,
    dependents: loan.dependents,
    employmentType: loan.employmentType,
    employmentYears: loan.employmentYears,
    assetsValue: loan.assetsValue,
  });
}

export interface LoanApplicationInput {
  tellerId: string;
  clientId: string;
  accountId: string;
  kind: LoanKind;
  amount: number;
  months: number;
  offerId?: string;
  purpose: string;
  requestedRatePercent: number;
  monthlyIncome: number;
  otherObligations: number;
  maritalStatus: MaritalStatus;
  age: number;
  dependents: number;
  employmentType: EmploymentType;
  employmentYears: number;
  assetsValue: number;
}

export function submitLoan(state: BankState, input: LoanApplicationInput, now: Date = new Date()): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = clientAccounts(state, client).find((a) => a.id === input.accountId);
  if (!acc) throw new Error("Wybierz konto klienta, na które wpłyną środki.");
  const kind: LoanKind = input.kind === "loan" || input.kind === "mortgage" ? input.kind : "credit";
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 50000) throw new Error("Minimalna kwota wniosku to 500,00 zł.");
  const months = Math.round(Number(input.months));
  if (!Number.isFinite(months) || months < 3 || months > 360) throw new Error("Okres spłaty musi być od 3 do 360 miesięcy.");
  const purpose = String(input.purpose ?? "").trim().slice(0, 120);
  if (purpose.length < 3) throw new Error("Podaj cel kredytu (min. 3 znaki).");
  let chosenOffer = input.offerId
    ? latestActiveOffer(state, (o) => o.id === String(input.offerId) && o.kind === "loan", now)
    : activeLoanOffer(state, kind, amount, months, now);
  if (input.offerId && !chosenOffer) throw new Error("Wybrana oferta kredytu nie jest aktywna.");
  const offer = chosenOffer ?? undefined;
  let rate = Number(input.requestedRatePercent);
  if (input.offerId && offer && offer.kind === "loan") rate = offer.ratePercent;
  if (!Number.isFinite(rate) || rate < 1 || rate > 30) throw new Error("Oprocentowanie musi być od 1% do 30%.");
  const income = Math.round(Number(input.monthlyIncome));
  if (!Number.isFinite(income) || income <= 0) throw new Error("Podaj miesięczny dochód netto (większy od zera).");
  const other = Math.round(Number(input.otherObligations) || 0);
  if (other < 0) throw new Error("Inne zobowiązania nie mogą być ujemne.");
  const age = Math.round(Number(input.age));
  if (!Number.isFinite(age) || age < 18 || age > 100) throw new Error("Wiek musi być od 18 do 100 lat.");
  const dependents = Math.round(Number(input.dependents) || 0);
  if (dependents < 0 || dependents > 20) throw new Error("Liczba osób na utrzymaniu musi być od 0 do 20.");
  const employmentYears = Number(input.employmentYears);
  if (!Number.isFinite(employmentYears) || employmentYears < 0 || employmentYears > 60) throw new Error("Staż pracy musi być od 0 do 60 lat.");
  const assets = Math.round(Number(input.assetsValue) || 0);
  if (assets < 0) throw new Error("Wartość majątku nie może być ujemna.");
  const maritalStatus: MaritalStatus = input.maritalStatus === "married" || input.maritalStatus === "divorced" || input.maritalStatus === "widowed" ? input.maritalStatus : "single";
  const employmentType: EmploymentType = input.employmentType === "uop" || input.employmentType === "contract" || input.employmentType === "self" ? input.employmentType : "none";
  state.loans.unshift({
    id: nid(state, "krd"),
    clientId: client.id,
    accountId: acc.id,
    kind,
    amount,
    currency: acc.currency ?? "PLN",
    ratePercent: Math.round(rate * 100) / 100,
    offerId: offer?.id,
    offerVersion: offer?.version,
    requestedRatePercent: Math.round(rate * 100) / 100,
    months,
    purpose,
    monthlyIncome: income,
    otherObligations: other,
    maritalStatus,
    age,
    dependents,
    employmentType,
    employmentYears: Math.round(employmentYears * 10) / 10,
    assetsValue: assets,
    status: "pending",
    rejectReason: "",
    createdBy: input.tellerId,
    createdAt: now.toISOString(),
    decidedBy: "",
    decidedAt: null,
    disbursedAt: null,
    rateChanged: false,
    installments: [],
  });
  return `Wniosek o ${LOAN_LABEL[kind].toLowerCase()} na ${(amount / 100).toFixed(2)} zł (wnioskowane ${rate}%) przekazany menedżerowi.`;
}

export function decideLoan(
  state: BankState,
  input: { managerId: string; loanId: string; approve: boolean; reason: string; finalRatePercent?: number },
  now: Date = new Date(),
): string {
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error("Nie znaleziono wniosku.");
  if (loan.status !== "pending") throw new Error("Ten wniosek został już rozpatrzony.");
  const reason = String(input.reason ?? "").trim().slice(0, 200);
  if (!input.approve && reason.length < 3) throw new Error("Podaj uzasadnienie odrzucenia (min. 3 znaki).");
  loan.decidedBy = input.managerId;
  loan.decidedAt = now.toISOString();
  if (!input.approve) {
    loan.status = "rejected";
    loan.rejectReason = reason;
    return "Wniosek odrzucony.";
  }
  const acc = state.accounts.find((a) => a.id === loan.accountId);
  if (!acc) throw new Error("Nie znaleziono konta klienta.");
  assertActive(acc);
  if (input.finalRatePercent !== undefined) {
    const r = Number(input.finalRatePercent);
    if (!Number.isFinite(r) || r < 1 || r > 30) throw new Error("Oprocentowanie po decyzji musi być od 1% do 30%.");
    if (Math.abs(r - loan.ratePercent) > 0.0001) {
      loan.ratePercent = Math.round(r * 100) / 100;
      loan.rateChanged = true;
    }
  }
  loan.status = "approved";
  loan.disbursedAt = now.toISOString();
  loan.installments = buildSchedule(loan.amount, loan.ratePercent, loan.months, now);
  const bankAcc = bankOperatingAccount(state);
  if (bankAcc.balance < loan.amount) throw new Error("Brak środków na rachunku operacyjnym banku. Udzielenie kredytu przekracza limit.");
  bankAcc.balance -= loan.amount;
  acc.balance += loan.amount;
  addTx(state, {
    accountId: acc.id,
    type: "loan_disbursement",
    amount: loan.amount,
    title: `${LOAN_LABEL[loan.kind]} nr ${loan.id} – wypłata środków`,
    counterparty: "BankSawrk",
    createdAt: now.toISOString(),
  });
  return `Wniosek zatwierdzony (${loan.ratePercent}%). ${(loan.amount / 100).toFixed(2)} zł wpłynęło na konto klienta.`;
}

export function submitSavingsRequest(
  state: BankState,
  input: { tellerId: string; clientId: string; sourceAccountId: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = state.accounts.find((a) => a.id === input.sourceAccountId && a.ownerId === client.id);
  if (!acc || acc.kind !== "personal") throw new Error("Wybierz osobiste konto klienta.");
  assertActive(acc);
  if (state.accounts.some((a) => a.ownerId === client.id && a.kind === "savings" && a.status === "active"))
    throw new Error("Klient ma już aktywne konto oszczędnościowe.");
  const req: SavingsRequest = {
    id: nid(state, "savreq"),
    clientId: client.id,
    sourceAccountId: acc.id,
    status: "pending",
    createdBy: input.tellerId,
    createdAt: now.toISOString(),
    decidedBy: "",
    decidedAt: null,
    rejectReason: "",
    ratePercent: 0,
  };
  state.savingsRequests.unshift(req);
  return `Wniosek o konto oszczędnościowe dla ${client.name} przekazany menedżerowi.`;
}

export function decideSavingsRequest(
  state: BankState,
  input: { managerId: string; requestId: string; approve: boolean; reason: string; ratePercent?: number },
  now: Date = new Date(),
): string {
  const req = state.savingsRequests.find((r) => r.id === input.requestId);
  if (!req) throw new Error("Nie znaleziono wniosku.");
  if (req.status !== "pending") throw new Error("Ten wniosek został już rozpatrzony.");
  const reason = String(input.reason ?? "").trim().slice(0, 200);
  if (!input.approve && reason.length < 3) throw new Error("Podaj uzasadnienie odrzucenia (min. 3 znaki).");
  req.decidedBy = input.managerId;
  req.decidedAt = now.toISOString();
  if (!input.approve) {
    req.status = "rejected";
    req.rejectReason = reason;
    return "Wniosek odrzucony.";
  }
  const rate = Number(input.ratePercent);
  if (!Number.isFinite(rate) || rate < 0 || rate > 30) throw new Error("Oprocentowanie miesięczne musi być od 0% do 30%.");
  const client = state.clients.find((c) => c.id === req.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const source = state.accounts.find((a) => a.id === req.sourceAccountId);
  if (!source) throw new Error("Nie znaleziono konta źródłowego.");
  const acc = openAccount(state, { clientId: client.id, kind: "savings", name: `${client.name} – konto oszczędnościowe` }, now).account;
  acc.savingsRatePercent = Math.round(rate * 100) / 100;
  acc.savingsLastInterestAt = now.toISOString();
  req.status = "approved";
  req.ratePercent = acc.savingsRatePercent;
  req.savingsAccountId = acc.id;
  req.rejectReason = reason;
  return `Konto oszczędnościowe otwarte z oprocentowaniem ${acc.savingsRatePercent}% miesięcznie.`;
}

export function closeSavingsAccount(
  state: BankState,
  input: { clientId: string; savingsAccountId: string; targetAccountId?: string },
  now: Date = new Date(),
): string {
  const acc = state.accounts.find((a) => a.id === input.savingsAccountId && a.ownerId === input.clientId && a.kind === "savings");
  if (!acc) throw new Error("Nie znaleziono konta oszczędnościowego.");
  if (acc.status !== "active") throw new Error("Konto jest już zamknięte.");
  let target = input.targetAccountId ? state.accounts.find((a) => a.id === input.targetAccountId && a.ownerId === input.clientId) : undefined;
  if (!target) target = state.accounts.find((a) => a.ownerId === input.clientId && a.kind === "personal" && a.status === "active");
  if (!target) throw new Error("Brak aktywnego konta osobistego do zwrotu środków.");
  applySavingsInterest(state, now);
  const amount = acc.balance;
  if (amount > 0) {
    acc.balance = 0;
    target.balance += amount;
    addTx(state, { accountId: acc.id, type: "transfer_out", amount: -amount, title: "Zamknięcie konta oszczędnościowego", counterparty: `${target.name} · ${target.number}`, createdAt: now.toISOString() });
    addTx(state, { accountId: target.id, type: "transfer_in", amount, title: "Zwrot z konta oszczędnościowego", counterparty: `${acc.name} · ${acc.number}`, createdAt: now.toISOString() });
  }
  acc.status = "closed";
  acc.savingsRatePercent = 0;
  return `Konto oszczędnościowe zamknięte. Na konto osobiste wróciło ${(amount / 100).toFixed(2)} zł.`;
}

export function requestCloseSavingsAccount(
  state: BankState,
  input: { clientId: string; savingsAccountId: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = state.accounts.find((a) => a.id === input.savingsAccountId && a.ownerId === client.id && a.kind === "savings");
  if (!acc || acc.status !== "active") throw new Error("Nie znaleziono aktywnego konta oszczędnościowego.");
  if ((state.savingsCloseRequests ?? []).some((r) => r.savingsAccountId === acc.id && r.status === "pending"))
    throw new Error("Wniosek o zamknięcie tego konta już oczekuje na decyzję.");
  applySavingsInterest(state, now);
  const req: SavingsCloseRequest = {
    id: nid(state, "scr"),
    clientId: client.id,
    savingsAccountId: acc.id,
    amount: acc.balance,
    status: "pending",
    createdBy: client.id,
    createdAt: now.toISOString(),
    decidedBy: "",
    decidedAt: null,
    rejectReason: "",
  };
  (state.savingsCloseRequests ??= []).unshift(req);
  return `Wniosek o zamknięcie konta oszczędnościowego i wypłatę ${(acc.balance / 100).toFixed(2)} zł wysłany do menedżera.`;
}

export function decideSavingsCloseRequest(
  state: BankState,
  input: { managerId: string; requestId: string; approve: boolean; reason?: string },
  now: Date = new Date(),
): string {
  const req = (state.savingsCloseRequests ?? []).find((r) => r.id === input.requestId);
  if (!req || req.status !== "pending") throw new Error("Nie znaleziono oczekującego wniosku.");
  const manager = state.staff.find((s) => s.id === input.managerId) ?? state.clients.find((c) => c.id === input.managerId);
  if (!manager) throw new Error("Nie znaleziono menedżera.");
  const acc = state.accounts.find((a) => a.id === req.savingsAccountId && a.kind === "savings");
  if (!acc) throw new Error("Nie znaleziono konta oszczędnościowego.");
  const client = state.clients.find((c) => c.id === req.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  if (!input.approve) {
    req.status = "rejected";
    req.decidedBy = input.managerId;
    req.decidedAt = now.toISOString();
    req.rejectReason = String(input.reason ?? "").trim().slice(0, 200);
    return "Wniosek o zamknięcie konta oszczędnościowego odrzucony.";
  }
  applySavingsInterest(state, now);
  const amount = acc.balance;
  let target = state.accounts.find((a) => a.ownerId === client.id && a.kind === "personal" && a.status === "active");
  if (!target) throw new Error("Brak aktywnego konta osobistego do zwrotu środków.");
  if (amount > 0) {
    acc.balance = 0;
    target.balance += amount;
    addTx(state, { accountId: acc.id, type: "transfer_out", amount: -amount, title: "Zamknięcie konta oszczędnościowego", counterparty: `${target.name} · ${target.number}`, createdAt: now.toISOString() });
    addTx(state, { accountId: target.id, type: "transfer_in", amount, title: "Zwrot z konta oszczędnościowego", counterparty: `${acc.name} · ${acc.number}`, createdAt: now.toISOString() });
  }
  acc.status = "closed";
  acc.savingsRatePercent = 0;
  req.status = "approved";
  req.amount = amount;
  req.decidedBy = input.managerId;
  req.decidedAt = now.toISOString();
  req.rejectReason = String(input.reason ?? "").trim().slice(0, 200);
  return `Konto oszczędnościowe zamknięte. Na konto osobiste wróciło ${(amount / 100).toFixed(2)} zł.`;
}

export function transferToSavings(
  state: BankState,
  input: { clientId: string; fromAccountId: string; savingsAccountId: string; amount: number },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const personal = state.accounts.find((a) => a.id === input.fromAccountId && a.ownerType === "client" && a.ownerId === client.id && (a.currency ?? "PLN") === "PLN" && a.kind === "personal" && a.status === "active");
  if (!personal) throw new Error("Brak aktywnego konta osobistego.");
  const savings = state.accounts.find((a) => a.id === input.savingsAccountId && a.ownerType === "client" && a.ownerId === client.id && (a.currency ?? "PLN") === "PLN" && (a.parentId == null || a.parentId === personal.id) && a.kind === "savings" && a.status === "active");
  if (!savings) throw new Error("Brak aktywnego konta oszczędnościowego.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę.");
  if (personal.balance < amount) throw new Error(`Brak środków na koncie osobistym (jest ${(personal.balance / 100).toFixed(2)} zł).`);
  personal.balance -= amount;
  savings.balance += amount;
  addTx(state, { accountId: personal.id, type: "transfer_out", amount: -amount, title: "Wpłata na konto oszczędnościowe", counterparty: `${savings.name} · ${savings.number}`, createdAt: now.toISOString() });
  addTx(state, { accountId: savings.id, type: "transfer_in", amount, title: "Wpłata z konta osobistego", counterparty: `${personal.name} · ${personal.number}`, createdAt: now.toISOString() });
  return `Przelano ${(amount / 100).toFixed(2)} zł na konto oszczędnościowe.`;
}

/** Automatyczne pobranie rat, których termin już minął (lub mija dziś). */
export function chargeDueInstallments(state: BankState, now: Date = new Date()): string[] {
  const notes: string[] = [];
  const penaltyPercent = state.loanPenaltyPercent ?? 10;
  for (const loan of state.loans) {
    if (loan.status !== "approved" && loan.status !== "defaulted") continue;
    if (loan.forgiven) continue;
    if (loan.defaulted) continue;
    const acc = state.accounts.find((a) => a.id === loan.accountId);
    if (!acc) continue;
    for (const inst of loan.installments) {
      if (inst.status === "paid") continue;
      if (Date.parse(inst.dueDate) > now.getTime()) continue;
      // W chwili terminu można jeszcze pobrać ratę bez kary.
      if (!inst.penaltyCharged && Date.parse(inst.dueDate) < now.getTime()) {
        inst.penalty = Math.round((inst.interest * penaltyPercent) / 100);
        inst.penaltyCharged = true;
      }
      const due = inst.total + (inst.penalty ?? 0);
      if (acc.status === "active" && acc.balance >= due) {
        acc.balance -= due;
        inst.status = "paid";
        inst.paidAt = now.toISOString();
        inst.paidAmount = due;
        addTx(state, {
          accountId: acc.id,
          type: "loan_installment",
          amount: -due,
          title: `Rata ${inst.no}/${loan.months} – ${LOAN_LABEL[loan.kind].toLowerCase()} nr ${loan.id}${(inst.penalty ?? 0) > 0 ? ` (kara ${(inst.penalty! / 100).toFixed(2)} zł)` : ""}`,
          counterparty: "BankSawrk",
          createdAt: now.toISOString(),
        });
        notify(state, loan.clientId, `inst:${loan.id}:${inst.no}:${warsawDay(now)}`, { kind: "installment", title: "Pobrano ratę kredytu", body: `${(due / 100).toFixed(2)} zł · rata ${inst.no}/${loan.months}`, ref: loan.id, day: warsawDay(now), now });
        notes.push(`Pobrano ratę ${inst.no} (${(due / 100).toFixed(2)} zł) z kredytu ${loan.id}.`);
      } else {
        inst.status = "overdue";
        notify(state, loan.clientId, `overdue:${loan.id}:${inst.no}:${warsawDay(now)}`, { kind: "installment", title: "Rata kredytu zaległa", body: `Rata ${inst.no}/${loan.months} nie została pobrana – brak środków.`, ref: loan.id, day: warsawDay(now), now });
      }
    }
    // Przejście na saldo ujemne po terminie ostatniej raty.
    const lastInst = loan.installments.length ? loan.installments[loan.installments.length - 1] : null;
    const allDuePassed = lastInst && Date.parse(lastInst.dueDate) < now.getTime();
    const hasUnpaid = loan.installments.some((i) => i.status !== "paid");
    if (allDuePassed && hasUnpaid && !loan.defaulted) {
      const remaining = loan.installments
        .filter((i) => i.status !== "paid")
        .reduce((s, i) => s + i.total + (i.penalty ?? 0), 0);
      acc.balance -= remaining;
      if (acc.negativeCovered === undefined) acc.negativeCovered = 0;
      loan.defaulted = true;
      loan.defaultedAt = now.toISOString();
      loan.defaultedAmount = remaining;
      loan.status = "defaulted";
      addTx(state, {
        accountId: acc.id,
        type: "loan_default",
        amount: -remaining,
        title: `Przejście kredytu ${loan.id} na saldo ujemne`,
        counterparty: "BankSawrk",
        createdAt: now.toISOString(),
      });
      audit(state, { actorId: "system", actorRole: "system", action: "loan_default", target: loan.id, result: "ok", reason: "Termin ostatniej raty minął, kredyt niespłacony", ref: loan.id, now });
      notes.push(`Kredyt ${loan.id} przeszedł na saldo ujemne: ${(remaining / 100).toFixed(2)} zł.`);
    }
    if (loan.installments.length > 0 && loan.installments.every((i) => i.status === "paid") && loan.status !== "defaulted") {
      loan.status = "paid";
      notes.push(`Kredyt ${loan.id} został w pełni spłacony.`);
    }
  }
  // Splata salda ujemnego zamyka zaleglosci kredytu.
  for (const loan of state.loans) {
    if (!loan.defaulted) continue;
    const acc = state.accounts.find((a) => a.id === loan.accountId);
    if (!acc) continue;
    const due = loan.defaultedAmount ?? 0;
    if (due <= 0) continue;
    if (acc.balance < due) continue;
    acc.balance -= due;
    if (acc.negativeCovered === undefined) acc.negativeCovered = 0;
    acc.negativeCovered = Math.max(0, acc.negativeCovered - due);
    loan.defaultedAmount = 0;
    loan.defaulted = false;
    loan.status = "paid";
    for (const inst of loan.installments) {
      if (inst.status !== "paid") {
        inst.status = "paid";
        inst.paidAt = now.toISOString();
        inst.paidAmount = inst.total + (inst.penalty ?? 0);
      }
    }
    addTx(state, {
      accountId: acc.id,
      type: "loan_repay",
      amount: -due,
      title: `Spłata salda ujemnego – kredyt ${loan.id}`,
      counterparty: "BankSawrk",
      createdAt: now.toISOString(),
    });
    notes.push(`Kredyt ${loan.id} został spłacony po uzupełnieniu salda ujemnego.`);
  }
  return notes;
}

export function relatedAccounts(state: BankState, client: Client): Account[] {
  const result = new Set<Account>();
  const accounts = state.accounts.filter((a) => a.ownerId === client.id);
  for (const a of accounts) result.add(a);
  // Konta firmowe powiazane z klientem (wlasciciel sklepu).
  const storeIds = state.kasaLinks?.filter((k) => k.clientId === client.id).map((k) => k.storeId) ?? [];
  for (const a of state.accounts) {
    if (a.ownerType === "store" && storeIds.includes(a.ownerId)) result.add(a);
  }
  // Karty: konta powiazane z kartami klienta.
  for (const card of state.cards.filter((c) => c.clientId === client.id)) {
    const a = state.accounts.find((x) => x.id === card.accountId);
    if (a) result.add(a);
  }
  return [...result];
}

export function forecloseLoan(
  state: BankState,
  input: { managerId?: string; staffId?: string; loanId: string; mode?: "a" | "b" | "c"; approved?: boolean; reason?: string },
  now: Date = new Date(),
): string {
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error("Nie znaleziono kredytu.");
  const client = state.clients.find((c) => c.id === loan.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = state.accounts.find((a) => a.id === loan.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  const overdue = loan.installments.filter((i) => i.status !== "paid" && Date.parse(i.dueDate) <= now.getTime());
  const remainingUnpaid = loan.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.total + (i.penalty ?? 0), 0);
  const lastInst = loan.installments.length ? loan.installments[loan.installments.length - 1] : null;
  const afterLastDue = !!lastInst && Date.parse(lastInst.dueDate) <= now.getTime();
  let mode: "a" | "b" | "c" = input.mode ?? (afterLastDue && remainingUnpaid > 0 ? "a" : overdue.length > 0 ? "b" : "c");
  if (mode === "c" && !input.approved) throw new Error("Wymagana zatwierdzenie menedżera.");
  const feeRate = mode === "a" ? 0.04 : 0.02;
  let amount = 0;
  if (mode === "a") amount = (loan.defaulted ? (loan.defaultedAmount ?? remainingUnpaid) : remainingUnpaid) * (1 + feeRate);
  else if (mode === "b") amount = overdue.reduce((s, i) => s + i.total + (i.penalty ?? 0), 0) * (1 + feeRate);
  else amount = Math.min(remainingUnpaid, overdue.reduce((s, i) => s + i.total + (i.penalty ?? 0), 0) || remainingUnpaid) * (1 + feeRate);
  amount = Math.round(amount);
  if (amount <= 0) throw new Error("Brak kwoty do windykacji.");

  // Zbierz wszystkie powiazane konta klienta.
  const related = relatedAccounts(state, client);
  let collected = 0;
  const usedRates: string[] = [];
  for (const a of related) {
    if (a.id === acc.id) continue;
    const currency = (a.currency ?? "PLN") as Currency;
    const rate = fxRate(currency, "PLN", now);
    const plnValue = Math.round(a.balance * rate);
    if (currency !== "PLN") usedRates.push(`${currency}: ${rate}`);
    // Konta walutowe: zamknij i przelej saldo (przeliczone po kursie).
    if (currency !== "PLN") {
      collected += plnValue;
      a.balance = 0;
      a.status = "closed";
    } else {
      const take = Math.min(a.balance, amount - collected);
      if (take > 0) {
        a.balance -= take;
        collected += take;
      }
    }
  }
  // Lokaty klienta.
  for (const dep of state.deposits.filter((d) => d.clientId === client.id && d.status === "active")) {
    const take = dep.amount;
    collected += take;
    if (dep.interestPaid > 0) amount += dep.interestPaid; // już wypłacone odsetki jako saldo ujemne
    dep.status = "closed";
    dep.closedAt = now.toISOString();
    dep.interestPaid = 0;
  }
  // Karty klienta: zablokuj.
  for (const card of state.cards.filter((c) => c.clientId === client.id)) { card.active = false; card.blockedReason = "windykacja"; }
  // Z konta osobistego PLN pobierz resztę.
  const takeFromPersonal = Math.min(Math.max(0, acc.balance), Math.max(0, amount - collected));
  acc.balance -= takeFromPersonal;
  collected += takeFromPersonal;
  // Konto firmowe: pobierz jeśli istnieje.
  const businessAcc = state.accounts.find((a) => a.ownerId === client.id && a.kind === "business" && a.id !== acc.id);
  if (businessAcc && businessAcc.status === "active") {
    const take = Math.min(businessAcc.balance, Math.max(0, amount - collected));
    if (take > 0) {
      businessAcc.balance -= take;
      collected += take;
    }
  }
  const remaining = Math.max(0, amount - collected);
  if (remaining > 0) {
    acc.balance -= remaining;
    if (acc.negativeCovered === undefined) acc.negativeCovered = 0;
    acc.negativeCovered += remaining;
  }
  // Kredyt spłacony jeśli pokryto.
  if (remaining === 0) {
    loan.status = "paid";
    loan.defaulted = false;
    loan.defaultedAmount = 0;
    for (const inst of loan.installments) {
      if (inst.status !== "paid") {
        inst.status = "paid";
        inst.paidAt = now.toISOString();
        inst.paidAmount = inst.total + (inst.penalty ?? 0);
      }
    }
  } else {
    loan.status = "defaulted";
    loan.defaulted = true;
    loan.defaultedAmount = remaining;
  }
  // Kara grzywny dla menedżera w trybie c, jeśli reklamacja zasadna (obsługa poza funkcją).
  addTx(state, {
    accountId: acc.id,
    type: "loan_default",
    amount: -amount,
    title: `Windykacja kredytu ${loan.id} (tryb ${mode})`,
    counterparty: "BankSawrk",
    createdAt: now.toISOString(),
  });
  audit(state, {
    actorId: input.staffId ?? input.managerId ?? "system",
    actorRole: input.managerId ? "manager" : "teller",
    action: "loan_foreclosure",
    target: loan.id,
    result: remaining === 0 ? "ok" : "partial",
    reason: input.reason ?? `Windykacja tryb ${mode}`,
    ref: loan.id,
    now,
  });
  const rateNote = usedRates.length ? ` Kursy: ${usedRates.join(", ")}.` : "";
  return `Windykacja kredytu ${loan.id}: zebrano ${(collected / 100).toFixed(2)} zł, pozostało ${(remaining / 100).toFixed(2)} zł salda ujemnego.${rateNote}`;
}

// Aliasy dla testów i UI.
export const windykuj = forecloseLoan;
export const collectLoan = forecloseLoan;
export const secureCollateral = forecloseLoan;

export function forgiveLoan(
  state: BankState,
  input: { managerId?: string; loanId: string; reason: string },
  now: Date = new Date(),
): string {
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error("Nie znaleziono kredytu.");
  if (loan.forgiven) throw new Error("Ten kredyt został już umorzony.");
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) throw new Error("Podaj uzasadnienie umorzenia (min. 3 znaki).");
  const acc = state.accounts.find((a) => a.id === loan.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  let amount = 0;
  if (loan.defaulted && loan.defaultedAmount) {
    amount = loan.defaultedAmount;
    acc.balance += amount;
  } else {
    // umorzenie aktywnego kredytu: zdejmij pozostały kapitał
    const unpaid = loan.installments.filter((i) => i.status !== "paid");
    amount = unpaid.reduce((s, i) => s + i.principal + (i.penalty ?? 0), 0);
    // nie zmieniamy salda ujemnego, ale oznaczamy raty jako umorzone
  }
  loan.forgiven = true;
  loan.forgivenAt = now.toISOString();
  loan.forgivenBy = input.managerId ?? "manager";
  loan.forgivenReason = reason;
  loan.forgivenAmount = amount;
  loan.status = "forgiven";
  for (const i of loan.installments) if (i.status !== "paid") i.status = "paid";
  addTx(state, {
    accountId: acc.id,
    type: "loan_forgive",
    amount: amount,
    title: `Umorzenie kredytu ${loan.id}`,
    counterparty: "BankSawrk",
    createdAt: now.toISOString(),
  });
  audit(state, { actorId: input.managerId ?? "manager", actorRole: "manager", action: "loan_forgive", target: loan.id, result: "ok", reason, ref: loan.id, now });
  return `Kredyt ${loan.id} umorzony. Dług ${(amount / 100).toFixed(2)} zł usunięty z salda.`;
}

export function setLoanPenaltyPercent(state: BankState, input: { percent: number }): void {
  const p = Number(input.percent);
  if (!Number.isFinite(p) || p < 0 || p > 200) throw new Error("Kara musi wynosić od 0 do 200% odsetek raty.");
  state.loanPenaltyPercent = p;
}

/**
 * Wcześniejsza spłata bez odsetek. Tryby:
 * - "full": cały pozostały kapitał,
 * - "partial": wybrana kwota kapitału,
 * - "installments": kapitał wybranych rat (numery rat).
 * Po spłacie kapitał się zmniejsza, a harmonogram przelicza się automatycznie (te same pozostałe miesiące i oprocentowanie).
 */
export function repayLoan(
  state: BankState,
  input: { loanId: string; mode: "full" | "partial" | "installments"; amount?: number; installmentNos?: number[] },
  now: Date = new Date(),
): string {
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error("Nie znaleziono kredytu.");
  if (loan.status !== "approved") throw new Error("Ten kredyt nie jest aktywny.");
  const acc = state.accounts.find((a) => a.id === loan.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  assertActive(acc);
  const unpaid = loan.installments.filter((i) => i.status !== "paid");
  if (unpaid.length === 0) throw new Error("Nie ma już nic do spłaty.");
  const remainingPrincipal = unpaid.reduce((s, i) => s + i.principal, 0);
  let pay = 0;
  let cleared: number[] = [];
  let label = "";
  if (input.mode === "full") {
    pay = remainingPrincipal;
    cleared = unpaid.map((i) => i.no);
    label = "spłata całego kapitału";
  } else if (input.mode === "partial") {
    pay = Math.round(Number(input.amount));
    if (!Number.isFinite(pay) || pay <= 0) throw new Error("Podaj poprawną kwotę spłaty kapitału.");
    if (pay > remainingPrincipal) throw new Error(`Pozostały kapitał to ${(remainingPrincipal / 100).toFixed(2)} zł.`);
    label = "spłata części kapitału";
    // Częściowa spłata: pokrywa kapitał najwcześniejszych rat, a reszta idzie na zmniejszenie kapitału.
    let left = pay;
    const sorted = [...unpaid].sort((a, b) => a.no - b.no);
    for (const inst of sorted) {
      if (left >= inst.principal) {
        left -= inst.principal;
        cleared.push(inst.no);
      } else break;
    }
  } else {
    const nos = [...new Set((input.installmentNos ?? []).map((n) => Math.round(Number(n))))].sort((a, b) => a - b);
    if (nos.length === 0) throw new Error("Wybierz co najmniej jedną ratę.");
    const chosen = unpaid.filter((i) => nos.includes(i.no));
    if (chosen.length === 0) throw new Error("Wybrane raty są już zapłacone albo nie istnieją.");
    pay = chosen.reduce((s, i) => s + i.principal, 0);
    cleared = chosen.map((i) => i.no);
    label = `spłata rat: ${chosen.map((i) => i.no).join(", ")} (bez odsetek)`;
  }
  if (acc.balance < pay) throw new Error(`Brak środków. Do spłaty potrzeba ${(pay / 100).toFixed(2)} zł.`);
  const bankAcc = bankOperatingAccount(state);
  acc.balance -= pay;
  bankAcc.balance += pay;
  addTx(state, {
    accountId: acc.id,
    type: "loan_repay",
    amount: -pay,
    title: `Wcześniejsza spłata – ${LOAN_LABEL[loan.kind].toLowerCase()} nr ${loan.id} (${label})`,
    counterparty: "BankSawrk",
    createdAt: now.toISOString(),
  });
  // Zachowaj numery, daty i historię także po spłacie rat spoza kolejności.
  for (const inst of unpaid) {
    if (!cleared.includes(inst.no)) continue;
    inst.status = "paid";
    inst.paidAt = now.toISOString();
    inst.paidAmount = inst.principal;
    inst.interest = 0;
    inst.total = inst.principal;
  }
  const remaining = unpaid.filter((i) => i.status !== "paid");
  if (!remaining.length) {
    loan.status = "paid";
  } else {
    // Kwota może obejmować tylko część kapitału pierwszej niezapłaconej raty.
    const rebuilt = buildSchedule(remainingPrincipal - pay, loan.ratePercent, remaining.length, now);
    remaining.forEach((inst, index) => {
      const { principal, interest, total } = rebuilt[index];
      Object.assign(inst, { principal, interest, total });
    });
  }
  const remainingAfter = loan.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.principal, 0);
  return `Wcześniejsza spłata ${(pay / 100).toFixed(2)} zł bez odsetek. Pozostały kapitał: ${(remainingAfter / 100).toFixed(2)} zł${loan.status === "paid" ? ". Kredyt spłacony w całości." : ". Harmonogram przeliczony."}`;
}

/* ------------------------------ karty ------------------------------ */

export function createVirtualCard(
  state: BankState,
  input: { clientId: string; accountId: string; pin?: string; limitSingle?: number; limitDaily?: number },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  assertActive(acc);
  const pin = /^\d{4}$/.test(String(input.pin ?? "")) ? String(input.pin) : String(Math.floor(1000 + Math.random() * 9000));
  const card: BankCard = {
    id: nid(state, "kart"),
    accountId: acc.id,
    clientId: client.id,
    number: newCardNumber(state),
    barcode: newBarcode(state),
    pin,
    limitSingle: Math.max(100, Math.round(Number(input.limitSingle) || 50000)),
    limitDaily: Math.max(100, Math.round(Number(input.limitDaily) || 100000)),
    active: true,
    virtual: true,
    createdAt: now.toISOString(),
    spentToday: 0,
    spentDay: "",
  };
  state.cards.unshift(card);
  return `Karta wirtualna utworzona. Numer ${card.number}, PIN ${card.pin}.`;
}

export function setCardActive(state: BankState, input: { cardId: string; active: boolean; actorId: string }): string {
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) throw new Error("Nie znaleziono karty.");
  if (card.active === input.active) return input.active ? "Karta jest już aktywna." : "Karta jest już zablokowana.";
  card.active = input.active;
  return input.active ? "Karta odblokowana." : "Karta zablokowana.";
}

export function setCardLimits(state: BankState, input: { cardId: string; limitSingle: number; limitDaily: number }): string {
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) throw new Error("Nie znaleziono karty.");
  const single = Math.round(Number(input.limitSingle));
  const daily = Math.round(Number(input.limitDaily));
  if (!Number.isFinite(single) || single < 100 || single > 100000000) throw new Error("Limit pojedynczej płatności musi być od 1 zł do 1 000 000 zł.");
  if (!Number.isFinite(daily) || daily < single || daily > 500000000) throw new Error("Limit dzienny musi być większy lub równy limitowi pojedynczej płatności.");
  card.limitSingle = single;
  card.limitDaily = daily;
  return "Limity karty zmienione.";
}

/* ------------------------------ konta (menedżer / admin) ------------------------------ */

function uniquePin(state: BankState): string {
  for (let i = 0; i < 200; i += 1) {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    const taken = state.clients.some((c) => c.pin === pin) || state.staff.some((s) => s.pin === pin) || state.admin.password === pin;
    if (!taken) return pin;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function uniqueEmail(state: BankState, base: string): string {
  let email = base;
  let n = 2;
  while (state.clients.some((c) => c.email.toLowerCase() === email.toLowerCase())) {
    email = base.replace("@", `${n}@`);
    n += 1;
  }
  return email;
}

function slugEmail(name: string, domain: string): string {
  const map: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z", ả: "a" };
  const s = String(name)
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (ch) => map[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
  return `${s || "klient"}@${domain}`;
}

export function createClient(
  state: BankState,
  input: { name: string; email?: string; password?: string; pin?: string; phone?: string },
  now: Date = new Date(),
): { client: Client; message: string } {
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (name.length < 2) throw new Error("Podaj imię i nazwisko (min. 2 znaki).");
  let email = String(input.email ?? "").trim().toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Podaj poprawny e-mail.");
  if (!email) email = slugEmail(name, "bank.pl");
  if (state.clients.some((c) => c.email.toLowerCase() === email)) throw new Error("Klient z takim e-mailem już istnieje.");
  const pin = /^\d{4}$/.test(String(input.pin ?? "")) ? String(input.pin) : uniquePin(state);
  if (state.clients.some((c) => c.pin === pin)) throw new Error("Ten PIN jest już zajęty.");
  const password = String(input.password ?? "").trim();
  const pass = password.length >= 6 ? password : "bank123";
  const client: Client = {
    id: nid(state, "cli"),
    name,
    email,
    password: pass,
    pin,
    phone: String(input.phone ?? "").trim().slice(0, 20),
    createdAt: now.toISOString(),
  } as Client;
  state.clients.push(client);
  return { client, message: `Klient ${name} dodany. Login: ${email}, hasło: ${pass}, PIN: ${pin}.` };
}

export function updateClient(
  state: BankState,
  input: { clientId: string; name?: string; email?: string; phone?: string; password?: string; pin?: string },
): string {
  const c = state.clients.find((x) => x.id === input.clientId);
  if (!c) throw new Error("Nie znaleziono klienta.");
  if (input.name !== undefined) {
    const n = String(input.name).trim().slice(0, 80);
    if (n.length < 2) throw new Error("Podaj imię i nazwisko (min. 2 znaki).");
    c.name = n;
  }
  if (input.email !== undefined) {
    const e = String(input.email).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error("Podaj poprawny e-mail.");
    if (state.clients.some((x) => x.id !== c.id && x.email.toLowerCase() === e)) throw new Error("Ten e-mail jest już zajęty.");
    c.email = e;
  }
  if (input.phone !== undefined) c.phone = String(input.phone).slice(0, 20);
  if (input.password !== undefined && String(input.password).length >= 6) c.password = String(input.password);
  if (input.pin !== undefined && String(input.pin).length > 0) {
    if (!/^\d{4}$/.test(String(input.pin))) throw new Error("PIN musi mieć 4 cyfry.");
    if (state.clients.some((x) => x.id !== c.id && x.pin === String(input.pin))) throw new Error("Ten PIN jest już zajęty.");
    c.pin = String(input.pin);
  }
  return "Dane klienta zaktualizowane.";
}

export function openAccount(
  state: BankState,
  input: { clientId: string; kind: "personal" | "business" | "savings"; name?: string; parentId?: string | null; dailyLimit?: number | null },
  now: Date = new Date(),
): { account: Account; message: string } {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const kind = input.kind === "business" || input.kind === "savings" ? input.kind : "personal";
  let parentId: string | null = null;
  if (input.parentId) {
    const parent = state.accounts.find((a) => a.id === input.parentId && a.ownerId === client.id);
    if (!parent) throw new Error("Nie znaleziono konta nadrzędnego (subkonta zakłada się pod konto firmowe klienta).");
    if (parent.kind !== "business") throw new Error("Subkonto może powstać tylko pod kontem firmowym.");
    parentId = parent.id;
  }
  const name = String(input.name ?? "").trim().slice(0, 80) || `${client.name} – konto ${kind === "business" ? "firmowe" : kind === "savings" ? "oszczędnościowe" : "osobiste"}`;
  const account: Account = {
    id: nid(state, "acc"),
    ownerId: client.id,
    ownerType: "client",
    kind,
    name,
    number: newAccountNumber(state),
    balance: 0,
    status: "active",
    createdAt: now.toISOString(),
    parentId,
    dailyLimit: typeof input.dailyLimit === "number" && input.dailyLimit > 0 ? Math.round(input.dailyLimit) : null,
    currency: "PLN",
  };
  state.accounts.push(account);
  return { account, message: `Konto „${account.name}” otwarte. Numer: ${account.number}.` };
}

export function setAccountStatus(state: BankState, input: { accountId: string; status: AccountStatus }): string {
  const acc = state.accounts.find((a) => a.id === input.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  if (acc.ownerType !== "client" && acc.ownerType !== "store") throw new Error("Tego konta nie można zmieniać z panelu.");
  acc.status = input.status === "blocked" || input.status === "closed" ? input.status : "active";
  return `Konto „${acc.name}”: ${acc.status === "active" ? "aktywne" : acc.status === "blocked" ? "zablokowane" : "zamknięte"}.`;
}

export function setAccountDailyLimit(state: BankState, input: { accountId: string; dailyLimit: number | null }): string {
  const acc = state.accounts.find((a) => a.id === input.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  if (input.dailyLimit === null) {
    acc.dailyLimit = null;
    return "Limit dzienny wyłączony.";
  }
  const v = Math.round(Number(input.dailyLimit));
  if (!Number.isFinite(v) || v < 0 || v > 1000000000) throw new Error("Podaj poprawny limit dzienny.");
  acc.dailyLimit = v > 0 ? v : null;
  return v > 0 ? `Limit dzienny ustawiony na ${(v / 100).toFixed(2)} zł.` : "Limit dzienny wyłączony.";
}

export function openCardForAccount(
  state: BankState,
  input: { accountId: string; pin?: string; limitSingle?: number; limitDaily?: number; virtual?: boolean },
  now: Date = new Date(),
): string {
  const acc = state.accounts.find((a) => a.id === input.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  assertActive(acc);
  const clientId = acc.ownerType === "client" ? acc.ownerId : acc.ownerType === "store" ? state.clients.find((c) => c.kasaRole === "owner" && c.kasaStoreId === acc.ownerId)?.id ?? "" : "";
  if (!clientId) throw new Error("Karta może być wydana tylko do konta klienta albo konta firmowego sklepu.");
  const pin = /^\d{4}$/.test(String(input.pin ?? "")) ? String(input.pin) : uniquePin(state);
  const card: BankCard = {
    id: nid(state, "kart"),
    accountId: acc.id,
    clientId,
    number: newCardNumber(state),
    barcode: newBarcode(state),
    pin,
    limitSingle: Math.max(100, Math.round(Number(input.limitSingle) || 100000)),
    limitDaily: Math.max(100, Math.round(Number(input.limitDaily) || 300000)),
    active: true,
    virtual: Boolean(input.virtual),
    createdAt: now.toISOString(),
    spentToday: 0,
    spentDay: "",
  };
  state.cards.unshift(card);
  return `Karta wydana: ${card.number}, PIN ${card.pin}, kod kreskowy ${card.barcode}.`;
}

export function createBankEmployee(
  state: BankState,
  input: { name: string; role: "teller" | "manager"; pin?: string; accountName?: string },
  now: Date = new Date(),
): string {
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (name.length < 2) throw new Error("Podaj imię i nazwisko pracownika banku.");
  let pin = /^\d{4}$/.test(String(input.pin ?? "")) ? String(input.pin) : uniquePin(state);
  if (state.staff.some((s) => s.pin === pin) || state.clients.some((c) => c.pin === pin)) throw new Error("Ten PIN jest już zajęty.");
  const email = uniqueEmail(state, slugEmail(name, "bank.pl"));
  const client: Client = {
    id: nid(state, "cli"),
    name,
    email,
    password: "bank123",
    pin,
    phone: "",
  };
  const account: Account = {
    id: nid(state, "acc"),
    ownerId: client.id,
    ownerType: "client",
    kind: "personal",
    name: `${name} – konto osobiste`,
    number: newAccountNumber(state),
    balance: 0,
    status: "active",
    createdAt: now.toISOString(),
    parentId: null,
    dailyLimit: null,
  };
  state.clients.push(client);
  state.accounts.push(account);
  state.staff.push({ id: nid(state, "st"), name, role: input.role === "manager" ? "manager" : "teller", pin, accountId: account.id, clientId: client.id });
  return `Pracownik banku ${name} (${input.role === "manager" ? "menedżer" : "pracownik"}) dodany. PIN: ${pin}. Konto osobiste do wynagrodzeń: ${account.number}. Logowanie klienta tym samym PIN-em.`;
}

/* ------------------------------ wynagrodzenia pracowników banku ------------------------------ */

export function orderSalary(
  state: BankState,
  input: { managerId: string; staffId: string; amount: number; title: string },
  now: Date = new Date(),
): string {
  const staff = state.staff.find((s) => s.id === input.staffId);
  if (!staff) throw new Error("Nie znaleziono pracownika banku.");
  const acc = state.accounts.find((a) => a.id === staff.accountId);
  if (!acc) throw new Error("Pracownik nie ma konta osobistego.");
  assertActive(acc);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę wynagrodzenia.");
  const bankAcc = bankOperatingAccount(state);
  if (bankAcc.balance < amount) throw new Error("Brak środków na rachunku operacyjnym banku (konto firmowe banku).");
  const title = String(input.title ?? "").trim().slice(0, 80) || "Wynagrodzenie";
  const at = now.toISOString();
  bankAcc.balance -= amount;
  acc.balance += amount;
  addTx(state, { accountId: bankAcc.id, type: "salary", amount: -amount, title: `${title} – ${staff.name}`, counterparty: staff.name, createdAt: at });
  addTx(state, { accountId: acc.id, type: "salary", amount, title: `${title} – BankSawrk`, counterparty: "BankSawrk", createdAt: at });
  state.salaries.unshift({ id: nid(state, "wyn"), staffId: staff.id, amount, title, createdAt: at, paidAt: at });
  return `Wynagrodzenie ${(amount / 100).toFixed(2)} zł wypłacone na konto ${staff.name}.`;
}

/* ------------------------------ faktury, zlecenia (konto firmowe) ------------------------------ */

export function createInvoice(
  state: BankState,
  input: { clientId: string; accountId: string; number?: string; contractor: string; contractorNumber?: string; amountNet: number; vatRate?: number; dueDate: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  if (acc.kind !== "business") throw new Error("Faktury wystawiasz tylko z konta firmowego.");
  assertActive(acc);
  const contractor = String(input.contractor ?? "").trim().slice(0, 80);
  if (contractor.length < 2) throw new Error("Podaj nazwę kontrahenta (min. 2 znaki).");
  const net = Math.round(Number(input.amountNet));
  if (!Number.isFinite(net) || net <= 0) throw new Error("Podaj poprawną kwotę netto faktury.");
  const vatRate = [0, 5, 8, 23].includes(Number(input.vatRate)) ? Number(input.vatRate) : 23;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.dueDate))) throw new Error("Podaj termin płatności (RRRR-MM-DD).");
  const gross = Math.round(net * (1 + vatRate / 100));
  const number = String(input.number ?? "").trim().slice(0, 30) || `FV/${monthKey(now).replace("-", "/")}/${String(state.invoices.length + 1).padStart(3, "0")}`;
  const contractorNumber = String(input.contractorNumber ?? "").replace(/\D/g, "");
  if (contractorNumber && !accountByNumber(state, contractorNumber)) throw new Error("Konto kontrahenta nie istnieje w banku.");
  const inv: Invoice = {
    id: nid(state, "fv"),
    accountId: acc.id,
    number,
    contractor,
    contractorNumber,
    amountNet: net,
    vatRate,
    amountGross: gross,
    dueDate: String(input.dueDate),
    status: "unpaid",
    createdAt: now.toISOString(),
    paidAt: null,
  };
  state.invoices.unshift(inv);
  return `Faktura ${number} na ${(gross / 100).toFixed(2)} zł wystawiona.`;
}

export function payInvoice(state: BankState, input: { invoiceId: string }, now: Date = new Date()): string {
  const inv = state.invoices.find((i) => i.id === input.invoiceId);
  if (!inv) throw new Error("Nie znaleziono faktury.");
  if (inv.status === "paid") throw new Error("Ta faktura jest już opłacona.");
  const acc = state.accounts.find((a) => a.id === inv.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  assertActive(acc);
  if (!inv.contractorNumber) throw new Error("Faktura nie ma konta kontrahenta w banku – nie można jej opłacić przelewem.");
  const to = accountByNumber(state, inv.contractorNumber);
  if (!to) throw new Error("Konto kontrahenta nie istnieje w banku.");
  assertActive(to);
  if (to.id === acc.id) throw new Error("Wybierz rachunek kontrahenta inny niż własny.");
  if (inv.amountGross > acc.balance) throw new Error("Brak środków na koncie firmowym.");
  const at = now.toISOString();
  acc.balance -= inv.amountGross;
  to.balance += inv.amountGross;
  inv.status = "paid";
  inv.paidAt = at;
  addTx(state, { accountId: acc.id, type: "invoice_pay", amount: -inv.amountGross, title: `Faktura ${inv.number} – ${inv.contractor}`, counterparty: `${inv.contractor} · ${to.number}`, createdAt: at });
  addTx(state, { accountId: to.id, type: "invoice_receive", amount: inv.amountGross, title: `Faktura ${inv.number} od ${acc.name}`, counterparty: `${acc.name} · ${acc.number}`, createdAt: at });
  return `Faktura ${inv.number} opłacona: ${(inv.amountGross / 100).toFixed(2)} zł.`;
}

export function createScheduledTransfer(
  state: BankState,
  input: { clientId: string; accountId: string; toNumber: string; amount: number; title: string; dueDate: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  assertActive(acc);
  const to = accountByNumber(state, input.toNumber);
  if (!to) throw new Error("Nie znaleziono konta odbiorcy.");
  if (to.id === acc.id) throw new Error("Nie można zaplanować przelewu na to samo konto.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę przelewu.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.dueDate))) throw new Error("Podaj datę przelewu (RRRR-MM-DD).");
  const title = String(input.title ?? "").trim().slice(0, 80) || "Przelew zaplanowany";
  state.scheduled.unshift({
    id: nid(state, "zcp"),
    accountId: acc.id,
    toNumber: to.number,
    amount,
    title,
    dueDate: input.dueDate,
    status: "planned",
    note: "",
    createdAt: now.toISOString(),
  });
  return `Zlecenie przelewu zaplanowane na ${input.dueDate}.`;
}

export function cancelScheduledTransfer(state: BankState, input: { scheduledId: string }): string {
  const s = state.scheduled.find((x) => x.id === input.scheduledId);
  if (!s) throw new Error("Nie znaleziono zlecenia.");
  if (s.status !== "planned") throw new Error("To zlecenie nie jest już oczekujące.");
  s.status = "cancelled";
  return "Zlecenie przelewu anulowane.";
}

export function createStandingOrder(
  state: BankState,
  input: { clientId: string; accountId: string; toNumber: string; amount: number; title: string; firstDate: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  assertActive(acc);
  const to = accountByNumber(state, input.toNumber);
  if (!to) throw new Error("Nie znaleziono konta odbiorcy.");
  if (to.id === acc.id) throw new Error("Nie można ustawić zlecenia stałego na to samo konto.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę zlecenia stałego.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.firstDate))) throw new Error("Podaj datę pierwszego przelewu (RRRR-MM-DD).");
  const title = String(input.title ?? "").trim().slice(0, 80) || "Zlecenie stałe";
  state.standing.unshift({ id: nid(state, "zst"), accountId: acc.id, toNumber: to.number, amount, title, nextDate: input.firstDate, active: true, createdAt: now.toISOString() });
  return `Zlecenie stałe ustawione: ${(amount / 100).toFixed(2)} zł co miesiąc, pierwszy przelew ${input.firstDate}.`;
}

export function cancelStandingOrder(state: BankState, input: { standingId: string }): string {
  const s = state.standing.find((x) => x.id === input.standingId);
  if (!s) throw new Error("Nie znaleziono zlecenia stałego.");
  s.active = false;
  return "Zlecenie stałe wyłączone.";
}

/* ------------------------------ gotówka, karty, podatki ------------------------------ */

/** Rozlicza wyłącznie bieżącą wpłatę kasową na udokumentowany debet klienta w PLN. */
function settleTellerDeposit(state: BankState, acc: Account, amount: number, now: Date): number {
  if (acc.balance >= 0 || acc.ownerType !== "client" || (acc.currency ?? "PLN") !== "PLN") return 0;
  const bank = state.accounts.find(a => a.ownerType === "bank" && (a.currency ?? "PLN") === "PLN");
  if (!bank || bank.status !== "active" || !Number.isSafeInteger(bank.balance + amount)) return 0;

  const debts = state.loans.filter(l => l.accountId === acc.id && l.defaulted);
  if (debts.reduce((sum, l) => sum + (l.defaultedAmount ?? 0), 0) !== -acc.balance) return 0;
  const verified: { loan: Loan; debit: Tx; due: number }[] = [];
  for (const loan of debts) {
    const due = loan.defaultedAmount ?? 0;
    if (loan.status !== "defaulted" || loan.forgiven || loan.clientId !== acc.ownerId ||
        (loan.currency ?? "PLN") !== "PLN" || !loan.defaultedAt || !Number.isSafeInteger(due) || due <= 0) return 0;
    const unpaid = loan.installments.filter(i => i.status !== "paid");
    if (!unpaid.length || unpaid.some(i => i.status !== "overdue" || !(Date.parse(i.dueDate) <= Date.parse(loan.defaultedAt!)))) return 0;
    const original = unpaid.reduce((sum, i) => sum + i.total + (i.penalty ?? 0), 0);
    // Starszy automat identyfikował obciążenie tytułem i czasem. Zbiorcze wpisy windykacji są odrębne.
    const matches = state.txs.filter(t => t.accountId === acc.id && t.type === "loan_default" &&
      t.createdAt === loan.defaultedAt && t.title === `Przejście kredytu ${loan.id} na saldo ujemne`);
    if (matches.length !== 1 || matches[0].amount !== -original) return 0;
    const debit = matches[0];
    if (!debit.id || verified.some(v => v.debit.id === debit.id)) return 0;
    const paid = state.txs.filter(t => t.accountId === bank.id && t.type === "loan_repay" && t.ref === debit.id)
      .reduce((sum, t) => sum + t.amount, 0);
    if (original - paid !== due) return 0;
    verified.push({ loan, debit, due });
  }

  // Historia jest zapisana od najnowszej operacji. Najpierw pokrywamy najstarszy debet.
  verified.sort((a, b) => state.txs.indexOf(b.debit) - state.txs.indexOf(a.debit));
  let available = amount;
  for (const { loan, debit, due } of verified) {
    if (!available) break;
    const recovered = Math.min(available, due);
    available -= recovered;
    bank.balance += recovered;
    addTx(state, { accountId: bank.id, type: "loan_repay", amount: recovered, ref: debit.id,
      title: `Wpłata w placówce na pokrycie debetu kredytu ${loan.id}`, counterparty: acc.name, createdAt: now.toISOString() });
    loan.defaultedAmount = due - recovered;
    if (loan.defaultedAmount > 0) continue;
    loan.defaulted = false;
    loan.status = "paid";
    for (const inst of loan.installments) {
      if (inst.status === "paid") continue;
      inst.status = "paid";
      inst.paidAt = now.toISOString();
      inst.paidAmount = inst.total + (inst.penalty ?? 0);
    }
  }
  return amount - available;
}

export function tellerCash(
  state: BankState,
  input: { tellerId: string; accountId: string; amount: number; kind: "deposit" | "withdraw" },
  now: Date = new Date(),
): string {
  const acc = state.accounts.find((a) => a.id === input.accountId && (a.ownerType === "client" || a.ownerType === "store"));
  if (!acc) throw new Error("Wybierz konto klienta.");
  assertActive(acc);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę.");
  const branch = (state.cashPoints ?? []).find((p) => p.id === "cash_branch");
  if (input.kind === "withdraw" && acc.kind === "savings") throw new Error("Z konta oszczędnościowego nie można wypłacać gotówki.");
  if (input.kind === "deposit") {
    const recovered = settleTellerDeposit(state, acc, amount, now);
    const prev = acc.balance;
    acc.balance += amount;
    if (prev < 0) {
      acc.negativeCovered = (acc.negativeCovered ?? 0) + Math.min(amount, -prev);
    }
    if (branch) branch.balance += amount - recovered;
    addTx(state, { accountId: acc.id, type: "cash_deposit", amount, title: "Wpłata gotówkowa w placówce", counterparty: "BankSawrk – placówka", createdAt: now.toISOString() });
    audit(state, { actorId: input.tellerId, actorRole: "teller", action: "teller_cash_deposit", target: acc.id, result: "ok", now });
    return `Wpłacono ${(amount / 100).toFixed(2)} zł gotówką na konto.`;
  }
  if (amount > acc.balance) throw new Error("Brak środków na koncie klienta.");
  if (branch && branch.balance < amount) throw new Error("Brak gotówki w kasie oddziału.");
  acc.balance -= amount;
  if (branch) branch.balance -= amount;
  addTx(state, { accountId: acc.id, type: "cash_withdraw", amount: -amount, title: "Wypłata gotówkowa w placówce", counterparty: "BankSawrk – placówka", createdAt: now.toISOString() });
  audit(state, { actorId: input.tellerId, actorRole: "teller", action: "teller_cash_withdraw", target: acc.id, result: "ok", now });
  return `Wypłacono ${(amount / 100).toFixed(2)} zł gotówką z konta.`;
}

export function moveBankCash(
  state: BankState,
  input: { fromId: string; toId: string; amount: number },
  now: Date = new Date(),
): string {
  const from = (state.cashPoints ?? []).find((p) => p.id === input.fromId);
  const to = (state.cashPoints ?? []).find((p) => p.id === input.toId);
  if (!from || !to || from.id === to.id) throw new Error("Wybierz dwa różne punkty gotówki.");
  if (!from.active || !to.active) throw new Error("Wybrany punkt gotówki jest nieaktywny.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę.");
  if (from.balance < amount) throw new Error(`Brak gotówki w ${from.name} (jest ${(from.balance / 100).toFixed(2)} zł).`);
  from.balance -= amount;
  to.balance += amount;
  audit(state, { actorId: "manager", actorRole: "manager", action: "move_bank_cash", target: `${from.id}->${to.id}`, result: "ok", reason: "", ref: "", now });
  return `Przeniesiono ${(amount / 100).toFixed(2)} zł z ${from.name} do ${to.name}.`;
}

export function moveCashToBank(
  state: BankState,
  input: { fromId: string; amount: number; actorId: string },
  now: Date = new Date(),
): string {
  const from = (state.cashPoints ?? []).find((p) => p.id === input.fromId);
  if (!from || !from.active) throw new Error("Wybierz aktywny punkt gotówki.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę.");
  if (from.balance < amount) throw new Error(`Brak gotówki w ${from.name} (jest ${(from.balance / 100).toFixed(2)} zł).`);
  const bankAcc = bankOperatingAccount(state);
  if (bankAcc.status !== "active") throw new Error("Główny rachunek banku jest nieaktywny.");
  from.balance -= amount;
  bankAcc.balance += amount;
  audit(state, { actorId: input.actorId, actorRole: "manager", action: "move_cash_to_bank", target: `${from.id}->bank`, result: "ok", reason: "", ref: "", now });
  return `Przeniesiono ${(amount / 100).toFixed(2)} zł z ${from.name} na główny rachunek banku.`;
}

export function vatFromReceipts(receipts: { total: number; createdAt: string }[], month: string): { gross: number; vat: number; count: number } {
  const list = receipts.filter((r) => r.createdAt.startsWith(month));
  const gross = list.reduce((s, r) => s + (Number(r.total) || 0), 0);
  return { gross, vat: Math.round((gross * 23) / 123), count: list.length };
}

export function syncTaxes(state: BankState, receipts: { total: number; createdAt: string }[], now: Date = new Date()): string {
  const month = monthKey(now);
  const { gross, vat, count } = vatFromReceipts(receipts, month);
  const existing = state.taxes.find((t) => t.kind === "VAT" && t.period === month);
  if (existing) {
    if (existing.status === "due") {
      existing.amount = vat;
      existing.note = `VAT 23% z ${count} paragonów kasy (sprzedaż ${(gross / 100).toFixed(2)} zł)`;
    }
  } else {
    state.taxes.unshift({
      id: nid(state, "pod"),
      kind: "VAT",
      period: month,
      amount: vat,
      note: `VAT 23% z ${count} paragonów kasy (sprzedaż ${(gross / 100).toFixed(2)} zł)`,
      status: "due",
      paidAt: null,
    });
  }
  return count > 0 ? `VAT za ${month}: ${(vat / 100).toFixed(2)} zł z ${count} paragonów kasy.` : `Brak paragonów kasy w ${month}. VAT za ten miesiąc wynosi 0 zł.`;
}

export function payTax(state: BankState, input: { taxId: string }, now: Date = new Date()): string {
  const bill = state.taxes.find((t) => t.id === input.taxId);
  if (!bill) throw new Error("Nie znaleziono podatku.");
  if (bill.status === "paid") throw new Error("Ten podatek jest już zapłacony.");
  const acc = storeAccount(state);
  assertActive(acc);
  if (bill.amount > acc.balance) throw new Error("Brak środków na koncie firmowym sklepu.");
  const taxAcc = taxAccount(state);
  acc.balance -= bill.amount;
  taxAcc.balance += bill.amount;
  bill.status = "paid";
  bill.paidAt = now.toISOString();
  addTx(state, { accountId: acc.id, type: "tax", amount: -bill.amount, title: `${bill.kind} za ${bill.period}`, counterparty: "Urząd Skarbowy", createdAt: now.toISOString() });
  addTx(state, { accountId: taxAcc.id, type: "tax", amount: bill.amount, title: `${bill.kind} za ${bill.period} – KasaSklep`, counterparty: "Sklep – konto firmowe", createdAt: now.toISOString() });
  return `${bill.kind} za ${bill.period} zapłacony z konta firmowego.`;
}

/* ------------------------------ integracja z kasą ------------------------------ */

export function payKasaPayouts(
  state: BankState,
  input: { period: string; items: { staffId: string; name: string; amount: number }[] },
  now: Date = new Date(),
): PayoutOrder {
  const store = storeAccount(state);
  const items: PayoutItem[] = [];
  for (const it of input.items) {
    const name = String(it.name ?? "").slice(0, 80);
    const amount = Math.round(Number(it.amount));
    const link = state.kasaLinks.find((l) => l.staffId === it.staffId);
    const acc = link ? state.accounts.find((a) => a.id === link.accountId) : undefined;
    if (!link || !acc || acc.status !== "active") {
      items.push({ staffId: it.staffId, name, amount: amount > 0 ? amount : 0, status: "no_account", message: `${name} nie ma aktywnego konta osobistego w BankSawrk (skontaktuj się z bankiem).` });
      continue;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      items.push({ staffId: it.staffId, name, amount: 0, status: "error", message: "Nieprawidłowa kwota wypłaty." });
      continue;
    }
    if (store.status !== "active") {
      items.push({ staffId: it.staffId, name, amount, status: "error", message: "Konto firmowe sklepu jest zablokowane." });
      continue;
    }
    if (store.balance < amount) {
      items.push({ staffId: it.staffId, name, amount, status: "error", message: "Brak środków na koncie firmowym sklepu." });
      continue;
    }
    const at = now.toISOString();
    const title = `Wypłata pracownika – ${name}${input.period ? ` (${input.period})` : ""}`.slice(0, 80);
    store.balance -= amount;
    acc.balance += amount;
    addTx(state, { accountId: store.id, type: "salary", amount: -amount, title, counterparty: `${name} · ${acc.number}`, createdAt: at });
    addTx(state, { accountId: acc.id, type: "salary", amount, title: `Wypłata z KasaSklep${input.period ? ` (${input.period})` : ""}`, counterparty: "Sklep – konto firmowe", createdAt: at });
    items.push({ staffId: it.staffId, name, amount, status: "paid", message: `Wypłacono ${(amount / 100).toFixed(2)} zł na konto ${acc.number}.` });
  }
  const paid = items.filter((i) => i.status === "paid").length;
  const status: PayoutOrder["status"] = paid === items.length && items.length > 0 ? "paid" : paid > 0 ? "partial" : "failed";
  const order: PayoutOrder = { id: nid(state, "zle"), source: "kasa", createdAt: now.toISOString(), period: input.period, status, items };
  state.payoutOrders.unshift(order);
  return order;
}

export function payKasaTax(
  state: BankState,
  input: { kind: TaxKind; period: string; amount: number; note?: string },
  now: Date = new Date(),
): TaxBill {
  const kind: TaxKind = input.kind === "PIT" ? "PIT" : input.kind === "ZUS" ? "ZUS" : "VAT";
  const period = String(input.period ?? "").slice(0, 20);
  if (!/^\d{4}-\d{2}$/.test(period)) throw new Error("Podaj okres podatku w formacie RRRR-MM.");
  let bill = state.taxes.find((t) => t.kind === kind && t.period === period);
  if (bill?.status === "paid") throw new Error(`${kind} za ${period} jest już zapłacony.`);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Kwota podatku musi być większa od zera.");
  const store = storeAccount(state);
  assertActive(store);
  if (amount > store.balance) throw new Error("Brak środków na koncie firmowym sklepu.");
  const taxAcc = taxAccount(state);
  const at = now.toISOString();
  const note = String(input.note ?? "").slice(0, 160) || `Podatek ${kind} za ${period} (z kasy)`;
  if (!bill) {
    bill = { id: nid(state, "pod"), kind, period, amount, note, status: "due", paidAt: null };
    state.taxes.unshift(bill);
  } else {
    bill.amount = amount;
    bill.note = note;
  }
  store.balance -= amount;
  taxAcc.balance += amount;
  bill.status = "paid";
  bill.paidAt = at;
  addTx(state, { accountId: store.id, type: "tax", amount: -amount, title: `${kind} za ${period}`, counterparty: "Urząd Skarbowy", createdAt: at });
  addTx(state, { accountId: taxAcc.id, type: "tax", amount, title: `${kind} za ${period} – KasaSklep`, counterparty: "Sklep – konto firmowe", createdAt: at });
  return bill;
}

/**
 * Zakłada konta bankowe pracownikom sklepu z kasy (każdy pracownik = klient banku z kontem osobistym).
 * Właściciel sklepu dostaje też dostęp do konta firmowego sklepu.
 */
export function syncKasaStaff(
  state: BankState,
  kasaStaff: { id: string; name: string; role: string; storeId: string }[],
  stores: { id: string; name: string }[],
  now: Date = new Date(),
): string[] {
  const currentStaff = new Set(kasaStaff.map(row => row.id));
  const knownStores = new Set(stores.map(row => row.id));
  for (const client of state.clients) {
    if (client.kasaRole === "owner" && client.kasaStaffId && client.kasaStoreId &&
        knownStores.has(client.kasaStoreId) && !currentStaff.has(client.kasaStaffId)) {
      // Zachowaj konto osobiste i historię. Po odejściu właściciel traci dostęp do konta sklepu.
      delete client.kasaRole;
    }
  }
  const notes: string[] = [];
  for (const st of kasaStaff) {
    const sid = String(st.id || "").trim();
    if (!sid) continue;
    const name = String(st.name || "Pracownik sklepu").slice(0, 80);
    let link = state.kasaLinks.find((l) => l.staffId === sid);
    let client = state.clients.find((c) => c.kasaStaffId === sid || (link && c.id === link.clientId));
    if (!client) {
      const email = uniqueEmail(state, slugEmail(name, "sklep.pl"));
      client = {
        id: nid(state, "cli"),
        name,
        email,
        password: "sklep123",
        pin: uniquePin(state),
        phone: "",
        kasaStaffId: sid,
        kasaStoreId: st.storeId,
        kasaRole: st.role,
      };
      state.clients.push(client);
      notes.push(`Konto klienta dla pracownika sklepu ${name} (${email}, PIN ${client.pin}).`);
    } else {
      client.name = name;
      client.kasaStaffId = sid;
      client.kasaStoreId = st.storeId;
      client.kasaRole = st.role;
    }
    if (!link) {
      let acc = state.accounts.find((a) => a.ownerType === "client" && a.ownerId === client!.id && a.kind === "personal");
      if (!acc) {
        acc = {
          id: nid(state, "acc"),
          ownerId: client.id,
          ownerType: "client",
          kind: "personal",
          name: `${name} – konto osobiste (pracownik sklepu)`,
          number: newAccountNumber(state),
          balance: 0,
          status: "active",
          createdAt: now.toISOString(),
          parentId: null,
          dailyLimit: null,
        };
        state.accounts.push(acc);
      }
      link = { staffId: sid, staffName: name, storeId: st.storeId, role: st.role, clientId: client.id, accountId: acc.id };
      state.kasaLinks.push(link);
      notes.push(`Konto bankowe ${acc.number} dla ${name}.`);
    } else {
      link.staffName = name;
      link.role = st.role;
      link.storeId = st.storeId;
    }
    // Konto firmowe sklepu (osobne od konta firmowego banku).
    if (st.role === "owner" && st.storeId) {
      const storeName = stores.find((x) => x.id === st.storeId)?.name || "Sklep";
      if (!state.accounts.some((a) => a.ownerType === "store" && a.ownerId === st.storeId)) {
        state.accounts.push({
          id: nid(state, "acc"),
          ownerId: st.storeId,
          ownerType: "store",
          kind: "business",
          name: `${storeName} – konto firmowe sklepu`,
          number: newAccountNumber(state),
          balance: 0,
          status: "active",
          createdAt: now.toISOString(),
          parentId: null,
          dailyLimit: null,
        });
        notes.push(`Konto firmowe sklepu ${storeName} utworzone.`);
      }
    }
  }
  return notes;
}

/* ------------------------------ start i automaty ------------------------------ */

/** Uzupełnia brakujące pola stanu (starsze zapisy w bazie). */
export function ensureBankExtras(state: BankState, now: Date = new Date()): void {
  state.admin ??= buildInitialState(now).admin;
  for (const loan of state.loans) {
    loan.requestedRatePercent ??= loan.ratePercent;
    loan.rateChanged ??= false;
  }
  if (!Array.isArray(state.kasaLinks)) state.kasaLinks = [];
  if (!Array.isArray(state.loyaltyLinks)) state.loyaltyLinks = [];
  if (!Array.isArray(state.savingsRequests)) state.savingsRequests = [];
  if (!Array.isArray(state.payoutOrders)) state.payoutOrders = [];
  if (!Array.isArray(state.invoices)) state.invoices = [];
  if (!Array.isArray(state.scheduled)) state.scheduled = [];
  if (!Array.isArray(state.standing)) state.standing = [];
  if (!state.clock || !state.clock.at) state.clock = { at: now.toISOString(), realAt: now.toISOString(), speed: 1 };
  for (const a of state.accounts) {
    if (a.status === undefined) a.status = "active";
    if (a.parentId === undefined) a.parentId = null;
    if (a.dailyLimit === undefined) a.dailyLimit = null;
  }
  for (const c of state.cards) {
    if (c.virtual === undefined) c.virtual = false;
  }
  for (const a of state.accounts) {
    if (!a.currency) a.currency = "PLN";
  }
  state.tariffs ??= [];
  if (!state.tariffs.some((t) => t.version === 1 && t.effectiveFrom === DEFAULT_TARIFF_FROM)) {
    state.tariffs.unshift(defaultTariff(now));
  }
  ensureOffers(state, now);
  state.exchanges ??= [];
  state.cardSales ??= [];
  state.cardReports ??= [];
  state.cashSettlements ??= [];
  if (!Array.isArray(state.cashPoints) || state.cashPoints.length === 0) {
    state.cashPoints = [
      { id: "cash_vault", kind: "vault", name: "Sejf banku", balance: 5000000, active: true },
      { id: "cash_branch", kind: "branch", name: "Kasa oddziału", balance: 1000000, active: true },
      { id: "cash_atm", kind: "atm", name: "Bankomat wirtualny", balance: 500000, active: true },
    ];
  }
  state.fees ??= [];
  state.notifications ??= [];
  state.recipients ??= [];
  state.budgets ??= [];
  state.complaints ??= [];
  state.serviceTickets ??= [];
  state.auditLog ??= [];
  state.tellerShifts ??= [];
  state.loanPenaltyPercent ??= 10;
  for (const a of state.accounts) a.negativeCovered ??= 0;
  for (const l of state.loans) for (const i of l.installments ?? []) { i.penalty ??= 0; i.penaltyCharged ??= false; }
  if (!state.accounts.some((a) => a.ownerType === "bank")) {
    state.accounts.push({
      id: "acc_bank",
      ownerId: "bank",
      ownerType: "bank",
      kind: "business",
      name: "BankSawrk – konto firmowe banku (operacyjne)",
      number: "12102000010000000000000606",
      balance: 0,
      status: "active",
      createdAt: now.toISOString(),
      parentId: null,
      dailyLimit: null,
    });
  }
  if (!state.accounts.some((a) => a.ownerType === "tax")) {
    state.accounts.push({
      id: "acc_tax",
      ownerId: "tax",
      ownerType: "tax",
      kind: "business",
      name: "Urząd Skarbowy – rachunek podatków",
      number: "12102000010000000000001010",
      balance: 0,
      status: "active",
      createdAt: now.toISOString(),
      parentId: null,
      dailyLimit: null,
    });
  }
}

/** Zlecenia zaplanowane i stałe: wykonuje te, których termin minął wg zegara banku. */
export function processScheduled(state: BankState, now: Date): string[] {
  const notes: string[] = [];
  const today = dayKey(now);
  for (const s of state.scheduled) {
    if (s.status !== "planned" || s.dueDate > today) continue;
    const from = state.accounts.find((a) => a.id === s.accountId);
    const to = accountByNumber(state, s.toNumber);
    const limitExceeded = from?.dailyLimit != null && outgoingToday(state, from.id, today) + s.amount > from.dailyLimit;
    if (!from || !to || from.id === to.id || from.status !== "active" || to.status !== "active" || s.amount > from.balance || limitExceeded) {
      s.status = "failed";
      s.note = !from || !to || from.id === to.id ? "Nieprawidłowy rachunek." : from.status !== "active" || to.status !== "active" ? "Jeden z rachunków jest nieaktywny." : limitExceeded ? "Przekroczony dzienny limit." : "Brak środków na koncie.";
      notes.push(`Zlecenie przelewu ${s.id} nie powiodło się: ${s.note}`);
      continue;
    }
    const fromCurrency = from.currency ?? "PLN";
    const toCurrency = to.currency ?? "PLN";
    let targetAmount = s.amount;
    let rate = 1;
    if (fromCurrency !== toCurrency) {
      try { rate = fxRate(fromCurrency, toCurrency, now); } catch { rate = 0; }
      if (!rate) { s.status = "failed"; s.note = "Brak kursu wymiany."; notes.push(`Zlecenie przelewu ${s.id} nie powiodło się: ${s.note}`); continue; }
      targetAmount = Math.round(s.amount * rate);
    }
    if (s.amount > from.balance) { s.status = "failed"; s.note = "Brak środków na koncie."; notes.push(`Zlecenie przelewu ${s.id} nie powiodło się: ${s.note}`); continue; }
    from.balance -= s.amount;
    const prevSched = to.balance;
    to.balance += targetAmount;
    if (prevSched < 0) to.negativeCovered = (to.negativeCovered ?? 0) + Math.min(targetAmount, -prevSched);
    const at = now.toISOString();
    addTx(state, { accountId: from.id, type: "scheduled", amount: -s.amount, title: s.title, counterparty: `${to.name} · ${to.number}`, createdAt: at, fromCurrency, toCurrency, sourceAmount: s.amount, targetAmount, fxRate: rate });
    addTx(state, { accountId: to.id, type: "scheduled", amount: targetAmount, title: s.title, counterparty: `${from.name} · ${from.number}`, createdAt: at, fromCurrency, toCurrency, sourceAmount: s.amount, targetAmount, fxRate: rate });
    s.status = "done";
    s.note = "";
    notes.push(`Wykonano zlecenie przelewu: ${s.title} (${(s.amount / 100).toFixed(2)} zł).`);
  }
  for (const so of state.standing) {
    if (!so.active || so.nextDate > today) continue;
    const from = state.accounts.find((a) => a.id === so.accountId);
    const to = accountByNumber(state, so.toNumber);
    const withinLimit = from?.dailyLimit == null || outgoingToday(state, from.id, today) + so.amount <= from.dailyLimit;
    if (from && to && from.id !== to.id && from.status === "active" && to.status === "active" && from.balance >= so.amount && withinLimit) {
      const fromCurrency = from.currency ?? "PLN";
      const toCurrency = to.currency ?? "PLN";
      let targetAmount = so.amount;
      let rate = 1;
      if (fromCurrency !== toCurrency) {
        try { rate = fxRate(fromCurrency, toCurrency, now); } catch { rate = 0; }
        if (!rate) { so.nextDate = dayKey(addMonths(new Date(`${so.nextDate}T12:00:00`), 1)); continue; }
        targetAmount = Math.round(so.amount * rate);
      }
      from.balance -= so.amount;
      const prevStand = to.balance;
      to.balance += targetAmount;
      if (prevStand < 0) to.negativeCovered = (to.negativeCovered ?? 0) + Math.min(targetAmount, -prevStand);
      const at = now.toISOString();
      addTx(state, { accountId: from.id, type: "standing", amount: -so.amount, title: `${so.title} (zlecenie stałe)`, counterparty: `${to.name} · ${to.number}`, createdAt: at, fromCurrency, toCurrency, sourceAmount: so.amount, targetAmount, fxRate: rate });
      addTx(state, { accountId: to.id, type: "standing", amount: targetAmount, title: `${so.title} (zlecenie stałe)`, counterparty: `${from.name} · ${from.number}`, createdAt: at, fromCurrency, toCurrency, sourceAmount: so.amount, targetAmount, fxRate: rate });
      notes.push(`Zlecenie stałe: ${so.title} (${(so.amount / 100).toFixed(2)} zł).`);
    }
    so.nextDate = dayKey(addMonths(new Date(`${so.nextDate}T12:00:00`), 1));
  }
  return notes;
}

/** Automaty banku: wygaszenie kodów, raty, zlecenia, liczniki kart. Liczone wg zegara banku. */
export function applySavingsInterest(state: BankState, now: Date = new Date()): void {
  for (const acc of state.accounts) {
    if (acc.kind !== "savings" || acc.status !== "active" || !acc.savingsRatePercent) continue;
    let cursor = new Date(acc.savingsLastInterestAt ?? acc.createdAt);
    let guard = 0;
    while (guard < 240) {
      guard += 1;
      const next = new Date(cursor);
      next.setMonth(next.getMonth() + 1);
      if (next.getTime() > now.getTime()) break;
      const interest = Math.round(acc.balance * (acc.savingsRatePercent / 100));
      if (interest > 0) {
        acc.balance += interest;
        addTx(state, { accountId: acc.id, type: "interest", amount: interest, title: `Odsetki miesięczne ${acc.savingsRatePercent}%`, counterparty: "BankSawrk", createdAt: next.toISOString() });
        notify(state, acc.ownerId, `interest:${acc.id}:${next.toISOString().slice(0, 7)}`, { kind: "transaction", title: "Odsetki z konta oszczędnościowego", body: `${(interest / 100).toFixed(2)} zł`, ref: acc.id, day: warsawDay(next), now: next });
      }
      acc.savingsLastInterestAt = next.toISOString();
      cursor = next;
    }
  }
}

export function runAutomation(state: BankState, realNow: Date = new Date()): string[] {
  const now = bankNow(state, realNow);
  const notes: string[] = [];
  for (const c of state.codes) {
    if (c.status === "active" && Date.parse(c.expiresAt) <= now.getTime()) c.status = "expired";
  }
  const today = dayKey(now);
  for (const card of state.cards) {
    if (card.spentDay !== today) {
      card.spentDay = today;
      card.spentToday = 0;
    }
  }
  const instNotes = chargeDueInstallments(state, now);
  for (const loan of state.loans) {
    // powiadomienie o racie (best-effort, raz na dzień)
  }
  notes.push(...instNotes);
  notes.push(...processScheduled(state, now));
  notes.push(...processRecurringFees(state, now));
  processCardReports(state, now);
  applySavingsInterest(state, now);
  checkLowBalance(state, now);
  for (const c of state.clients) checkBudgets(state, c.id, now);
  return notes;
}

/* ====================== AKTUALIZACJA: RDZEŃ FINANSOWY ====================== */

export const DEFAULT_TARIFF_FROM = "1970-01-01T00:00:00.000Z";
export const WARSAW_TZ = "Europe/Warsaw";

/** Klucz dnia bankowego w strefie Europe/Warsaw (YYYY-MM-DD). */
export function warsawDay(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: WARSAW_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function warsawOffsetMs(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: WARSAW_TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** Moment zakończenia dnia (23:59:59.999) w strefie Europe/Warsaw. */
export function warsawEndOfDay(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Nieprawidłowa data dnia.");
  const midday = new Date(`${day}T12:00:00Z`);
  const offset = warsawOffsetMs(midday);
  return new Date(Date.parse(`${day}T23:59:59.999Z`) - offset);
}

function defaultTariff(now: Date): Tariff {
  return {
    id: "tar_1",
    version: 1,
    effectiveFrom: DEFAULT_TARIFF_FROM,
    createdAt: now.toISOString(),
    createdBy: "system",
    cardFeePercent: 0,
    transferFee: 0,
    fxFeePercent: 0,
    atmFee: 0,
    monthlyFee: 0,
    note: "Taryfa domyślna – wszystkie opłaty 0 do świadomego włączenia.",
    status: "active",
  };
}

/** Taryfa obowiązująca w danym czasie bankowym (najnowsza wersja z effectiveFrom <= czas). */
export function activeTariff(state: BankState, now: Date = new Date()): Tariff {
  const list = state.tariffs?.length ? state.tariffs : [defaultTariff(now)];
  const eligible = list
    .filter((t) => t.status === "active" && Date.parse(t.effectiveFrom) <= now.getTime())
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || b.version - a.version);
  return eligible[0] ?? list.slice().sort((a, b) => a.version - b.version)[0];
}

export function saveTariff(
  state: BankState,
  input: { effectiveFrom?: string; cardFeePercent?: number; transferFee?: number; fxFeePercent?: number; atmFee?: number; monthlyFee?: number; note?: string },
  actorId: string,
  now: Date = new Date(),
): string {
  const list = (state.tariffs ??= [defaultTariff(now)]);
  const version = Math.max(0, ...list.map((t) => t.version)) + 1;
  const effectiveFrom = input.effectiveFrom ? new Date(input.effectiveFrom) : now;
  if (Number.isNaN(effectiveFrom.getTime())) throw new Error("Podaj poprawną datę obowiązywania taryfy.");
  if (effectiveFrom.getTime() < now.getTime() - 60000) throw new Error("Data obowiązywania nie może być w przeszłości.");
  const pct = (v: unknown, label: string) => {
    const n = Number(v ?? 0);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`${label} musi być od 0% do 100%.`);
    return Math.round(n * 100) / 100;
  };
  const fee = (v: unknown, label: string) => {
    const n = Math.round(Number(v ?? 0));
    if (!Number.isFinite(n) || n < 0 || n > 100000000) throw new Error(`${label} musi być od 0 zł do 1 000 000 zł.`);
    return n;
  };
  const tariff: Tariff = {
    id: `tar_${version}`,
    version,
    effectiveFrom: effectiveFrom.toISOString(),
    createdAt: now.toISOString(),
    createdBy: actorId,
    cardFeePercent: pct(input.cardFeePercent, "Prowizja kartowa"),
    transferFee: fee(input.transferFee, "Opłata za przelew"),
    fxFeePercent: pct(input.fxFeePercent, "Opłata za wymianę"),
    atmFee: fee(input.atmFee, "Opłata bankomatowa"),
    monthlyFee: fee(input.monthlyFee, "Opłata miesięczna"),
    note: String(input.note ?? "").trim().slice(0, 160),
    status: "draft",
  };
  list.push(tariff);
  return `Taryfa wersja ${version} zapisana (od ${tariff.effectiveFrom.slice(0, 10)}).`;
}

export function activateTariff(state: BankState, input: { tariffId: string }, actorId: string, now: Date = new Date()): string {
  const t = (state.tariffs ?? []).find((x) => x.id === input.tariffId);
  if (!t) throw new Error("Nie znaleziono taryfy.");
  if (t.status === "withdrawn") throw new Error("Taryfa wycofana.");
  t.status = "active";
  if (Date.parse(t.effectiveFrom) > now.getTime()) {
    // keep future date
  } else {
    t.effectiveFrom = now.toISOString();
  }
  audit(state, { actorId, actorRole: "manager", action: "tariff_activate", target: t.id, result: "ok", now });
  return `Aktywowano taryfę v${t.version} (od ${t.effectiveFrom.slice(0, 10)}).`;
}

export function tariffExample(state: BankState, input: { tariffId?: string; amount?: number; months?: number }, now: Date = new Date()): { monthlyFee: number; cardFee: number; total: number } {
  const t = input.tariffId ? (state.tariffs ?? []).find((x) => x.id === input.tariffId) : activeTariff(state, now);
  if (!t) throw new Error("Nie znaleziono taryfy.");
  const amount = Math.round(Number(input.amount ?? 100000));
  const months = Math.max(1, Math.round(Number(input.months ?? 1)));
  const monthly = t.monthlyFee;
  const cardFee = Math.round((amount * t.cardFeePercent) / 100);
  return { monthlyFee: monthly, cardFee, total: monthly * months + cardFee };
}

/* ------------------------------ oferta produktów ------------------------------ */

function ensureOffers(state: BankState, now: Date): void {
  if (state.offers?.length) return;
  const created = now.toISOString();
  const offers: ProductOffer[] = [];
  for (const d of DEPOSIT_RATES) {
    offers.push({
      id: `dep_${d.months}m`,
      kind: "deposit",
      name: `Lokata ${d.months} miesięcy`,
      currency: "PLN",
      months: d.months,
      minAmount: 10000,
      ratePercent: d.ratePercent,
      status: "active",
      version: 1,
      effectiveFrom: DEFAULT_TARIFF_FROM,
      createdAt: created,
      createdBy: "system",
    });
  }
  (["loan", "credit", "mortgage"] as LoanKind[]).forEach((kind) => {
    offers.push({
      id: `loan_${kind}`,
      kind: "loan",
      name: LOAN_LABEL[kind],
      currency: "PLN",
      months: 12,
      minAmount: 50000,
      ratePercent: LOAN_RATES[kind],
      status: "active",
      version: 1,
      effectiveFrom: DEFAULT_TARIFF_FROM,
      createdAt: created,
      createdBy: "system",
    });
  });
  state.offers = offers;
}

function latestActiveOffer(state: BankState, pred: (o: ProductOffer) => boolean, now: Date): ProductOffer | undefined {
  const list = (state.offers ?? []).filter((o) => o.status === "active" && Date.parse(o.effectiveFrom) <= now.getTime() && pred(o));
  return list.sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || b.version - a.version)[0];
}

export function activeDepositOffer(state: BankState, months: number, now: Date): ProductOffer | undefined {
  return latestActiveOffer(state, (o) => o.kind === "deposit" && o.currency === "PLN" && o.months === months, now);
}

export function activeLoanOffer(state: BankState, kind: LoanKind, amount: number, months: number, now: Date): ProductOffer | undefined {
  return (
    latestActiveOffer(state, (o) => o.kind === "loan" && o.id.endsWith(`_${kind}`) && o.currency === "PLN" && amount >= o.minAmount, now) ??
    latestActiveOffer(state, (o) => o.kind === "loan" && o.id.endsWith(`_${kind}`) && o.currency === "PLN", now)
  );
}

export function saveOffer(
  state: BankState,
  input: { id?: string; kind: "deposit" | "loan"; name: string; currency?: Currency; months: number; minAmount: number; ratePercent: number; activate?: boolean; effectiveFrom?: string },
  actorId: string,
  now: Date = new Date(),
): string {
  ensureOffers(state, now);
  const kind = input.kind;
  const name = String(input.name ?? "").trim().slice(0, 100);
  if (name.length < 2) throw new Error("Podaj nazwę produktu (min. 2 znaki).");
  const currency: Currency = input.currency && CURRENCIES.includes(input.currency) ? input.currency : "PLN";
  if (currency !== "PLN") throw new Error("Oferta w tej wersji obsługuje rachunki w PLN.");
  const months = Math.round(Number(input.months));
  if (kind === "deposit" && !(months >= 1 && months <= 120)) throw new Error("Okres lokaty musi być od 1 do 120 miesięcy.");
  if (kind === "loan" && !(months >= 3 && months <= 360)) throw new Error("Okres kredytu musi być od 3 do 360 miesięcy.");
  const minAmount = Math.round(Number(input.minAmount));
  if (!Number.isSafeInteger(minAmount) || minAmount < (kind === "deposit" ? 10000 : 50000)) throw new Error("Nieprawidłowa minimalna kwota produktu.");
  const ratePercent = Number(input.ratePercent);
  if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 30) throw new Error("Oprocentowanie musi być od 0% do 30%.");
  const effectiveFrom = input.effectiveFrom ? new Date(input.effectiveFrom) : now;
  if (Number.isNaN(effectiveFrom.getTime())) throw new Error("Nieprawidłowa data obowiązywania oferty.");
  const list = state.offers!;
  const id = String(input.id ?? "").trim().slice(0, 60) || `${kind === "deposit" ? "dep" : "loan"}_${nid(state, "of")}`;
  const prev = list.filter((o) => o.id === id);
  if (prev.length && prev[0].kind !== kind) throw new Error("Nie można zmienić typu produktu.");
  const version = Math.max(0, ...prev.map((o) => o.version)) + 1;
  if (input.activate !== false) {
    for (const o of prev) if (o.status === "active") o.status = "withdrawn";
  }
  list.push({
    id,
    kind,
    name,
    currency,
    months,
    minAmount,
    ratePercent: Math.round(ratePercent * 100) / 100,
    status: input.activate === false ? "withdrawn" : "active",
    version,
    effectiveFrom: effectiveFrom.toISOString(),
    createdAt: now.toISOString(),
    createdBy: actorId,
  });
  return `Oferta „${name}” zapisana jako wersja ${version}${input.activate === false ? " (wycofana)" : " (aktywna)"}.`;
}

export function withdrawOffer(state: BankState, input: { id: string }, now: Date = new Date()): string {
  ensureOffers(state, now);
  let changed = 0;
  for (const o of state.offers!) if (o.id === input.id && o.status === "active") { o.status = "withdrawn"; changed += 1; }
  if (!changed) throw new Error("Nie znaleziono aktywnej oferty o tym identyfikatorze.");
  return "Oferta wycofana. Aktywne umowy zachowują ustalone warunki.";
}

/* ------------------------------ UP-02: waluty i kantor ------------------------------ */

const FX_BASE: Record<Exclude<Currency, "PLN">, number> = { EUR: 4.28, USD: 3.95, GBP: 5.02 };

export interface FxQuote {
  currency: Exclude<Currency, "PLN">;
  day: string;
  buy: number;
  sell: number;
}

function fxSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministyczne kursy symulowane na dzień bankowy (Europe/Warsaw). Stałe w ciągu dnia. */
export function fxTable(now: Date): FxQuote[] {
  const day = warsawDay(now);
  return (["EUR", "USD", "GBP"] as Exclude<Currency, "PLN">[]).map((currency) => {
    const pct = ((fxSeed(day + ":" + currency) % 2001) - 1000) / 10000;
    const mid = Math.round(FX_BASE[currency] * 100 * (1 + pct)) / 100;
    return {
      currency,
      day,
      buy: Math.round(mid * 0.98 * 10000) / 10000,
      sell: Math.round(mid * 1.02 * 10000) / 10000,
    };
  });
}

function fxRate(from: Currency, to: Currency, now: Date): number {
  if (from === to) return 1;
  const table = fxTable(now);
  const plnValue = (c: Currency, side: "buy" | "sell") => {
    if (c === "PLN") return 1;
    const q = table.find((x) => x.currency === c);
    if (!q) throw new Error("Nieobsługiwana waluta.");
    return q[side];
  };
  // Sprzedajemy walutę źródłową (bank kupuje po buy), kupujemy docelową (bank sprzedaje po sell).
  return plnValue(from, "buy") / plnValue(to, "sell");
}

/** Podgląd kursu wymiany między dwiema walutami w danym dniu bankowym. */
export function fxQuote(from: Currency, to: Currency, now: Date = new Date()): { day: string; rate: number } {
  if (from === to) return { day: warsawDay(now), rate: 1 };
  return { day: warsawDay(now), rate: Math.round(fxRate(from, to, now) * 10000) / 10000 };
}

function bankCurrencyAccount(state: BankState, currency: Currency, now: Date): Account {
  let acc = state.accounts.find((a) => a.ownerType === "bank" && (a.currency ?? "PLN") === currency);
  if (!acc) {
    acc = {
      id: `acc_bank_${currency.toLowerCase()}`,
      ownerId: "bank",
      ownerType: "bank",
      kind: "business",
      name: `BankSawrk – rachunek operacyjny ${currency}`,
      number: newAccountNumber(state),
      balance: 0,
      status: "active",
      createdAt: now.toISOString(),
      parentId: null,
      dailyLimit: null,
      currency,
    };
    state.accounts.push(acc);
  }
  return acc;
}

export function openCurrencyAccount(
  state: BankState,
  input: { clientId: string; currency: Currency },
  now: Date = new Date(),
): { account: Account; message: string } {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  if (!CURRENCIES.includes(input.currency) || input.currency === "PLN") throw new Error("Wybierz walutę EUR, USD albo GBP.");
  const existing = state.accounts.find((a) => a.ownerType === "client" && a.ownerId === client.id && a.currency === input.currency && a.status !== "closed");
  if (existing) throw new Error(`Masz już rachunek ${input.currency}: ${existing.number}.`);
  const account: Account = {
    id: nid(state, "acc"),
    ownerId: client.id,
    ownerType: "client",
    kind: "personal",
    name: `${client.name} – konto ${input.currency}`,
    number: newAccountNumber(state),
    balance: 0,
    status: "active",
    createdAt: now.toISOString(),
    parentId: null,
    dailyLimit: null,
    currency: input.currency,
  };
  state.accounts.push(account);
  return { account, message: `Konto ${input.currency} otwarte. Numer: ${account.number}.` };
}

export function exchangeCurrency(
  state: BankState,
  input: { clientId: string; fromAccountId: string; toAccountId: string; amount: number; expectedDay?: string; expectedRate?: number },
  now: Date = new Date(),
): { quote: { rate: number; fee: number; received: number; day: string }; message: string } {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const from = canUseAccountForClient(state, client, input.fromAccountId);
  const to = canUseAccountForClient(state, client, input.toAccountId);
  const fromCur = from.currency ?? "PLN";
  const toCur = to.currency ?? "PLN";
  if (from.id === to.id || fromCur === toCur) throw new Error("Wybierz rachunki w różnych walutach.");
  assertActive(from);
  assertActive(to);
  const amount = Math.round(Number(input.amount));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę do wymiany.");
  if (amount > from.balance) throw new Error("Brak środków na rachunku źródłowym.");
  const day = warsawDay(now);
  if (input.expectedDay && input.expectedDay !== day) throw new Error("Kurs zmienił się (nowy dzień bankowy). Sprawdź nowy podgląd.");
  const rate = Math.round(fxRate(fromCur, toCur, now) * 10000) / 10000;
  if (input.expectedRate !== undefined && Math.abs(rate - Number(input.expectedRate)) > 0.00005) throw new Error("Kurs zmienił się. Sprawdź nowy podgląd.");
  const tariff = activeTariff(state, now);
  const gross = Math.floor(amount * rate);
  if (gross <= 0) throw new Error("Kwota po wymianie jest zbyt mała.");
  const fee = tariff.fxFeePercent > 0 ? Math.round((gross * tariff.fxFeePercent) / 100) : 0;
  const received = gross - fee;
  if (received <= 0) throw new Error("Kwota po opłacie jest zbyt mała.");
  const at = now.toISOString();
  const bankFrom = bankCurrencyAccount(state, fromCur, now);
  const bankTo = bankCurrencyAccount(state, toCur, now);
  from.balance -= amount;
  to.balance += received;
  bankFrom.balance += amount;
  bankTo.balance -= gross;
  const title = `Wymiana ${fromCur}→${toCur} · kurs ${rate} · opłata ${(fee / 100).toFixed(2)} ${CURRENCY_LABEL[toCur]}`;
  addTx(state, { accountId: from.id, type: "exchange_out", amount: -amount, title, counterparty: `Kantor BankSawrk · ${to.number}`, createdAt: at });
  addTx(state, { accountId: to.id, type: "exchange_in", amount: received, title: `Wymiana ${fromCur}→${toCur} · kurs ${rate}`, counterparty: `Kantor BankSawrk · ${from.number}`, createdAt: at });
  (state.exchanges ??= []).unshift({
    id: nid(state, "fx"),
    clientId: client.id,
    fromAccountId: from.id,
    toAccountId: to.id,
    fromCurrency: fromCur,
    toCurrency: toCur,
    amount,
    rate,
    fee,
    received,
    day,
    createdAt: at,
  });
  return {
    quote: { rate, fee, received, day },
    message: `Wymieniono ${(amount / 100).toFixed(2)} ${fromCur} na ${(received / 100).toFixed(2)} ${toCur} (kurs ${rate}, opłata ${(fee / 100).toFixed(2)} ${toCur}).`,
  };
}

/* ------------------------------ UP-19: raport dzienny kart ------------------------------ */

export function processCardReports(state: BankState, now: Date): void {
  const today = warsawDay(now);
  const existing = new Set((state.cardReports ?? []).map((r) => r.id));
  const groups = new Map<string, { storeId: string; day: string; gross: number; fee: number; net: number; count: number }>();
  for (const sale of state.cardSales ?? []) {
    if (sale.day >= today) continue;
    const key = `${sale.storeId}/${sale.day}`;
    const g = groups.get(key) ?? { storeId: sale.storeId, day: sale.day, gross: 0, fee: 0, net: 0, count: 0 };
    g.gross += sale.gross;
    g.fee += sale.fee;
    g.net += sale.net;
    g.count += 1;
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    const id = `card_${g.storeId}_${g.day}`;
    if (existing.has(id)) continue;
    (state.cardReports ??= []).unshift({
      id,
      storeId: g.storeId,
      day: g.day,
      gross: g.gross,
      fee: g.fee,
      net: g.net,
      count: g.count,
      createdAt: now.toISOString(),
    });
  }
}

/* ------------------------------ UP-21: rozliczenie gotówki kasy ------------------------------ */

export function settleKasaCash(
  state: BankState,
  input: {
    storeId: string; day: string; cashIn: number; refunds: number;
    receiptIds?: string[]; refundIds?: string[]; manual?: boolean;
  },
  now: Date = new Date(),
): CashSettlement {
  const storeId = String(input.storeId ?? "");
  const day = String(input.day ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !storeId || storeId.length > 100) throw new Error("Nieprawidłowe dane rozliczenia gotówki.");
  const cashIn = Math.round(Number(input.cashIn));
  const refunds = Math.round(Number(input.refunds));
  if (!Number.isSafeInteger(cashIn) || !Number.isSafeInteger(refunds) || cashIn < 0 || refunds < 0) throw new Error("Nieprawidłowe kwoty rozliczenia gotówki.");
  const receiptIds = [...new Set(input.receiptIds ?? [])].sort();
  const refundIds = [...new Set(input.refundIds ?? [])].sort();
  const sourceKey = [...receiptIds.map((id) => "r:" + id), ...refundIds.map((id) => "f:" + id)].join("|");
  let sourceHash = 0;
  for (let i = 0; i < sourceKey.length; i += 1) sourceHash = (sourceHash * 31 + sourceKey.charCodeAt(i)) >>> 0;
  const id = sourceKey ? `cash_${storeId}_${day}_${sourceHash.toString(36)}` : `cash_${storeId}_${day}`;
  const prior = state.cashSettlements?.find((s) => s.id === id);
  if (prior) return prior;
  if (sourceKey) {
    const used = new Set<string>();
    for (const prev of state.cashSettlements ?? []) {
      for (const rid of prev.receiptIds ?? []) used.add("r:" + rid);
      for (const fid of prev.refundIds ?? []) used.add("f:" + fid);
    }
    if (receiptIds.some((rid) => used.has("r:" + rid)) || refundIds.some((fid) => used.has("f:" + fid)))
      throw new Error("Część operacji gotówkowych została już rozliczona. Odśwież stan kasy.");
  }
  if (!input.manual && warsawEndOfDay(day).getTime() > now.getTime()) throw new Error("Rozliczenie gotówki jest możliwe dopiero po 23:59 danego dnia (czas banku).");
  const store = state.accounts.find((a) => a.ownerType === "store" && a.ownerId === storeId);
  if (!store) throw new Error("Brak konta firmowego tego sklepu w banku.");
  const amount = cashIn - refunds;
  const at = input.manual ? now.toISOString() : warsawEndOfDay(day).toISOString();
  let txId: string | null = null;
  let status: CashSettlement["status"] = "settled";
  let note = "";
  let vat = 0;
  let incomeTax = 0;
  let credited = 0;
  if (amount < 0) {
    status = "discrepancy";
    note = "Zwroty gotówkowe przewyższają wpływy gotówkowe dnia. Wymaga uzgodnienia – bez obciążenia konta.";
  } else if (amount === 0) {
    note = "Brak nierozliczonych wpływów gotówkowych dnia.";
  } else if (store.status !== "active") {
    status = "discrepancy";
    note = "Konto firmowe sklepu jest nieaktywne. Wymaga uzgodnienia.";
  } else {
    const title = `Wpłata gotówkowa – rozliczenie kasy ${day}`;
    vat = Math.round((amount * 23) / 123);
    incomeTax = Math.round((amount - vat) * 0.12);
    credited = Math.max(0, amount - incomeTax);
    store.balance += credited;
    const vault = (state.cashPoints ?? []).find((p) => p.id === "cash_vault");
    if (vault) vault.balance += amount;
    const taxAcc = taxAccount(state);
    if (incomeTax > 0) {
      taxAcc.balance += incomeTax;
      addTx(state, {
        accountId: taxAcc.id,
        type: "tax",
        amount: incomeTax,
        title: `PIT od gotówki – kasa ${day}`,
        counterparty: "KasaSklep – rozliczenie gotówki",
        createdAt: at,
      });
    }
    const tx: Omit<Tx, "id" | "status"> = {
      accountId: store.id,
      type: "cash_settlement",
      amount: credited,
      title,
      counterparty: "KasaSklep – rozliczenie gotówki",
      createdAt: at,
    };
    addTx(state, tx);
    txId = state.txs[0].id;
    note = `Gotówka brutto ${(amount / 100).toFixed(2)} zł; VAT ${(vat / 100).toFixed(2)} zł; podatek dochodowy ${(incomeTax / 100).toFixed(2)} zł; netto na konto firmowe ${(credited / 100).toFixed(2)} zł.`;
  }
  const record: CashSettlement = {
    id,
    storeId,
    day,
    cashIn,
    refunds,
    amount,
    gross: amount,
    vat,
    tax: incomeTax,
    net: credited,
    ...(receiptIds.length ? { receiptIds } : {}),
    ...(refundIds.length ? { refundIds } : {}),
    ...(input.manual ? { manual: true } : {}),
    status,
    note,
    txId,
    createdAt: now.toISOString(),
  };
  (state.cashSettlements ??= []).unshift(record);
  return record;
}

/* ------------------------------ UP-07/UP-11: karta i bankomat ------------------------------ */

export function setCardControls(
  state: BankState,
  input: { cardId: string; frozen?: boolean; onlineEnabled?: boolean; foreignEnabled?: boolean; atmEnabled?: boolean; atmLimitSingle?: number; atmLimitDaily?: number },
): string {
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) throw new Error("Nie znaleziono karty.");
  if (input.frozen !== undefined) card.frozen = Boolean(input.frozen);
  if (input.onlineEnabled !== undefined) card.onlineEnabled = Boolean(input.onlineEnabled);
  if (input.foreignEnabled !== undefined) card.foreignEnabled = Boolean(input.foreignEnabled);
  if (input.atmEnabled !== undefined) card.atmEnabled = Boolean(input.atmEnabled);
  if (input.atmLimitSingle !== undefined) {
    const v = Math.round(Number(input.atmLimitSingle));
    if (!Number.isSafeInteger(v) || v < 0) throw new Error("Nieprawidłowy limit pojedynczej wypłaty w bankomacie.");
    card.atmLimitSingle = v;
  }
  if (input.atmLimitDaily !== undefined) {
    const v = Math.round(Number(input.atmLimitDaily));
    if (!Number.isSafeInteger(v) || v < 0) throw new Error("Nieprawidłowy dzienny limit wypłat w bankomacie.");
    card.atmLimitDaily = v;
  }
  return "Ustawienia karty zapisane.";
}

export function atmWithdraw(
  state: BankState,
  input: { cardNumber?: string; barcode?: string; pin?: string; amount: number },
  now: Date = new Date(),
  verifyPin = (stored: string, pin: string) => stored === pin,
): { message: string; amount: number } {
  const num = String(input.cardNumber ?? "").replace(/\D/g, "");
  const bar = String(input.barcode ?? "").replace(/\D/g, "");
  const card = state.cards.find((c) => (num && c.number === num) || (bar && c.barcode === bar));
  if (!card) throw new Error("Nie znaleziono karty w banku.");
  if (!card.active) throw new Error("Karta jest zablokowana administracyjnie.");
  if (card.frozen) throw new Error("Karta jest tymczasowo zamrożona.");
  if (card.atmEnabled === false) throw new Error("Wypłaty z bankomatu są wyłączone dla tej karty.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota wypłaty.");
  const single = card.atmLimitSingle ?? card.limitSingle;
  if (amount > single) throw new Error(`Kwota przekracza limit pojedynczej wypłaty w bankomacie (${(single / 100).toFixed(2)} zł).`);
  const today = dayKey(now);
  const spent = card.atmSpentDay === today ? (card.atmSpentToday ?? 0) : 0;
  const daily = card.atmLimitDaily ?? card.limitDaily;
  if (spent + amount > daily) throw new Error(`Kwota przekracza dzienny limit wypłat w bankomacie (${(daily / 100).toFixed(2)} zł, wykorzystano ${(spent / 100).toFixed(2)} zł).`);
  if (!/^\d{4}$/.test(String(input.pin ?? ""))) throw new Error("Podaj 4-cyfrowy PIN karty.");
  if (!verifyPin(card.pin, String(input.pin))) throw new Error("Błędny PIN karty.");
  const acc = state.accounts.find((a) => a.id === card.accountId);
  if (!acc) throw new Error("Nie znaleziono konta karty.");
  assertActive(acc);
  if (acc.kind === "savings") throw new Error("Z konta oszczędnościowego nie można wypłacać z bankomatu.");
  const tariff = activeTariff(state, now);
  const fee = Math.round(Number(tariff.atmFee) || 0);
  if (amount + fee > acc.balance) throw new Error("Brak środków na koncie klienta.");
  const atm = (state.cashPoints ?? []).find((p) => p.id === "cash_atm");
  if (!atm || atm.balance < amount) throw new Error("Bankomat nie ma wystarczającej gotówki.");
  const at = now.toISOString();
  acc.balance -= amount + fee;
  atm.balance -= amount;
  if (fee > 0) {
    const bankAcc = bankOperatingAccount(state);
    bankAcc.balance += fee;
    addTx(state, { accountId: acc.id, type: "fee", amount: -fee, title: `Opłata bankomatowa (taryfa v${tariff.version})`, counterparty: "BankSawrk", createdAt: at });
    addTx(state, { accountId: bankAcc.id, type: "fee", amount: fee, title: `Opłata bankomatowa – ${acc.name}`, counterparty: acc.name, createdAt: at });
  }
  card.atmSpentDay = today;
  card.atmSpentToday = spent + amount;
  addTx(state, { accountId: acc.id, type: "atm_withdraw", amount: -amount, title: `Wypłata z bankomatu`, counterparty: "Bankomat wirtualny", createdAt: at });
  notify(state, card.clientId, `atm:${card.id}:${today}`, { kind: "transaction", title: "Wypłata z bankomatu", body: `${(amount / 100).toFixed(2)} zł`, ref: card.id, day: today, now });
  return { message: `Wypłacono ${(amount / 100).toFixed(2)} zł z bankomatu${fee > 0 ? ` (opłata ${(fee / 100).toFixed(2)} zł)` : ""}.`, amount };
}

export function atmDeposit(
  state: BankState,
  input: { cardNumber?: string; barcode?: string; pin?: string; amount: number },
  now: Date = new Date(),
  verifyPin = (stored: string, pin: string) => stored === pin,
): { message: string; amount: number } {
  const num = String(input.cardNumber ?? "").replace(/\D/g, "");
  const bar = String(input.barcode ?? "").replace(/\D/g, "");
  const card = state.cards.find((c) => (num && c.number === num) || (bar && c.barcode === bar));
  if (!card) throw new Error("Nie znaleziono karty w banku.");
  if (!card.active || card.frozen) throw new Error("Karta jest zablokowana lub zamrożona.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota wpłaty.");
  if (!/^\d{4}$/.test(String(input.pin ?? ""))) throw new Error("Podaj 4-cyfrowy PIN karty.");
  if (!verifyPin(card.pin, String(input.pin))) throw new Error("Błędny PIN karty.");
  const acc = state.accounts.find((a) => a.id === card.accountId);
  if (!acc) throw new Error("Nie znaleziono konta karty.");
  assertActive(acc);
  const atm = (state.cashPoints ?? []).find((p) => p.id === "cash_atm");
  if (!atm) throw new Error("Bankomat niedostępny.");
  const at = now.toISOString();
  acc.balance += amount;
  atm.balance += amount;
  addTx(state, { accountId: acc.id, type: "atm_deposit", amount, title: "Wpłata w bankomacie", counterparty: "Bankomat wirtualny", createdAt: at });
  return { message: `Wpłacono ${(amount / 100).toFixed(2)} zł w bankomacie.`, amount };
}

/* ------------------------------ UP-19 zwrot prowizji ------------------------------ */

export function refundCardCommission(
  state: BankState,
  input: { receiptId: string; amount: number },
  now: Date = new Date(),
): { feeRefunded: number; message: string } {
  const receiptId = String(input.receiptId ?? "").trim();
  if (!receiptId) throw new Error("Podaj identyfikator paragonu.");
  const sale = (state.cardSales ?? []).find((s) => s.receiptId === receiptId && (s.gross ?? 0) > 0);
  if (!sale) throw new Error("Nie znaleziono sprzedaży kartowej dla tego paragonu.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę zwrotu.");
  const already = Number(sale.refunded ?? 0);
  if (amount > sale.gross - already) throw new Error("Kwota zwrotu przekracza niezwróconą część sprzedaży.");
  const feeAlready = Number(sale.feeRefunded ?? 0);
  const feeShare = Math.min(sale.fee - feeAlready, Math.round((sale.fee * amount) / sale.gross));
  sale.refunded = already + amount;
  sale.feeRefunded = feeAlready + feeShare;
  // Zapisz wpis zwrotu (ujemne kwoty) dla raportu dziennego.
  (state.cardSales ??= []).unshift({
    id: nid(state, "cs"),
    receiptId,
    storeId: sale.storeId,
    gross: -amount,
    fee: -feeShare,
    net: -(amount - feeShare),
    day: warsawDay(now),
    createdAt: now.toISOString(),
    refunded: 0,
    feeRefunded: 0,
  });
  if (feeShare > 0) {
    const store = state.accounts.find((a) => a.ownerType === "store" && a.ownerId === sale.storeId);
    const bankAcc = bankOperatingAccount(state);
    if (store) store.balance += feeShare;
    bankAcc.balance -= feeShare;
    const at = now.toISOString();
    if (store) addTx(state, { accountId: store.id, type: "card_fee_refund", amount: feeShare, title: `Zwrot prowizji kartowej – paragon ${receiptId}`, counterparty: "BankSawrk", createdAt: at });
    addTx(state, { accountId: bankAcc.id, type: "card_fee_refund", amount: -feeShare, title: `Zwrot prowizji kartowej – paragon ${receiptId}`, counterparty: store?.name ?? "Sklep", createdAt: at });
  }
  return { feeRefunded: feeShare, message: `Zwrócono prowizję w wysokości ${(feeShare / 100).toFixed(2)} zł (proporcjonalnie do kwoty zwrotu).` };
}

/* ------------------------------ powiadomienia ------------------------------ */

export function notify(
  state: BankState,
  clientId: string,
  key: string,
  input: { kind: string; title: string; body: string; ref?: string; day?: string; now?: Date },
): void {
  if (!state.clients.some((c) => c.id === clientId)) return;
  const id = `ntf_${key.replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 120)}`;
  if ((state.notifications ?? []).some((n) => n.id === id)) return;
  (state.notifications ??= []).unshift({
    id,
    clientId,
    kind: input.kind,
    title: input.title,
    body: input.body,
    ref: input.ref,
    day: input.day ?? warsawDay(input.now ?? new Date()),
    createdAt: (input.now ?? new Date()).toISOString(),
    read: false,
  });
}

/* ------------------------------ UP-03 wyciąg i potwierdzenie ------------------------------ */

export function accountStatement(
  state: BankState,
  input: { accountId: string; from: string; to: string },
): { accountId: string; currency: string; opening: number; closing: number; inflow: number; outflow: number; entries: { id: string; createdAt: string; type: string; amount: number; title: string; counterparty: string; status: "done" | "rejected" }[] } {
  const acc = state.accounts.find((a) => a.id === input.accountId);
  if (!acc) throw new Error("Nie znaleziono rachunku.");
  const from = new Date(input.from);
  const to = new Date(input.to);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Error("Nieprawidłowy zakres dat.");
  const toEnd = new Date(to); toEnd.setHours(23, 59, 59, 999);
  const entries = state.txs
    .filter((t) => t.accountId === acc.id && new Date(t.createdAt) >= from && new Date(t.createdAt) <= toEnd)
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  // saldo otwarcia = bieżące saldo minus suma wszystkich transakcji w zakresie
  const delta = entries.reduce((s, t) => s + t.amount, 0);
  const opening = acc.balance - delta;
  const closing = acc.balance;
  const inflow = entries.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const outflow = entries.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  return { accountId: acc.id, currency: acc.currency ?? "PLN", opening, closing, inflow, outflow, entries: entries.map((t) => ({ id: t.id, createdAt: t.createdAt, type: t.type, amount: t.amount, title: t.title, counterparty: t.counterparty, status: t.status ?? "done" })) };
}

/* ------------------------------ UP-04 analiza wydatków ------------------------------ */

const SPEND_CATEGORIES = ["zakupy", "transport", "rachunki", "rozrywka", "przelewy", "inne"];

export function spendAnalysis(
  state: BankState,
  input: { clientId: string; month: string; currency?: string },
): { month: string; currency: string; totalOut: number; byCategory: Record<string, number>; budgets: { category: string; planned: number; spent: number }[] } {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const accs = clientAccounts(state, client).filter((a) => a.status !== "closed");
  const currency = input.currency || "PLN";
  const filteredAccs = accs.filter((a) => (a.currency ?? "PLN") === currency);
  const ids = new Set(filteredAccs.map((a) => a.id));
  const ownAccIds = new Set(accs.map((a) => a.id));
  const month = input.month;
  const txs = state.txs.filter((t) => ids.has(t.accountId) && t.createdAt.startsWith(month) && t.amount < 0);
  const byCategory: Record<string, number> = {};
  for (const c of SPEND_CATEGORIES) byCategory[c] = 0;
  let totalOut = 0;
  for (const t of txs) {
    // pomijaj wymianę walut i przesunięcia między własnymi rachunkami
    if (t.type === "exchange_out") continue;
    if (t.type === "transfer_out") {
      const cp = t.counterparty || "";
      const ownNumbers = accs.map((a) => a.number);
      if (ownNumbers.some((n) => cp.includes(n))) continue;
    }
    const cat = t.category && SPEND_CATEGORIES.includes(t.category) ? t.category : guessCategory(t);
    const amt = Math.abs(t.amount);
    byCategory[cat] = (byCategory[cat] ?? 0) + amt;
    totalOut += amt;
  }
  const budgets = (state.budgets ?? [])
    .filter((b) => b.clientId === client.id && (b.currency ?? "PLN") === currency)
    .map((b) => ({
      category: b.category,
      planned: b.amount,
      spent: byCategory[b.category] ?? 0,
    }));
  return { month, currency, totalOut, byCategory, budgets };
}

function guessCategory(t: Tx): string {
  const title = (t.title || "").toLowerCase();
  if (title.includes("transport") || title.includes("paliwo") || title.includes("bilet")) return "transport";
  if (title.includes("rachun") || title.includes("prąd") || title.includes("gaz") || title.includes("internet")) return "rachunki";
  if (title.includes("rozryw") || title.includes("kino") || title.includes("gra")) return "rozrywka";
  if (t.type === "transfer_out" || t.type === "scheduled" || t.type === "standing") return "przelewy";
  return "zakupy";
}

/* ------------------------------ UP-05 odbiorcy i QR ------------------------------ */

export function saveRecipient(
  state: BankState,
  input: { clientId: string; name: string; accountNumber: string; currency?: Currency; templateAmount?: number; templateTitle?: string; favorite?: boolean },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const name = String(input.name ?? "").trim().slice(0, 80);
  const number = String(input.accountNumber ?? "").trim().slice(0, 60);
  if (name.length < 2) throw new Error("Podaj nazwę odbiorcy.");
  if (number.length < 5) throw new Error("Podaj numer rachunku odbiorcy.");
  const dup = (state.recipients ?? []).find((r) => r.clientId === client.id && r.accountNumber === number && r.id !== undefined);
  if (dup) throw new Error("Taki odbiorca już istnieje na liście.");
  const currency: Currency = input.currency && CURRENCIES.includes(input.currency) ? input.currency : "PLN";
  const rec: Recipient = {
    id: nid(state, "rcp"),
    clientId: client.id,
    name,
    accountNumber: number,
    currency,
    favorite: Boolean(input.favorite),
    templateAmount: input.templateAmount != null ? Math.round(Number(input.templateAmount)) : null,
    templateTitle: String(input.templateTitle ?? "").trim().slice(0, 80),
    createdAt: now.toISOString(),
  };
  (state.recipients ??= []).unshift(rec);
  return `Zapisano odbiorcę ${name}.`;
}

export function deleteRecipient(state: BankState, input: { clientId: string; recipientId: string }): string {
  const list = state.recipients ?? [];
  const idx = list.findIndex((r) => r.id === input.recipientId && r.clientId === input.clientId);
  if (idx < 0) throw new Error("Nie znaleziono odbiorcy.");
  list.splice(idx, 1);
  return "Usunięto odbiorcę z listy (historia pozostaje).";
}

export function toggleRecipientFavorite(state: BankState, input: { clientId: string; recipientId: string }): string {
  const rec = (state.recipients ?? []).find((r) => r.id === input.recipientId && r.clientId === input.clientId);
  if (!rec) throw new Error("Nie znaleziono odbiorcy.");
  rec.favorite = !rec.favorite;
  return rec.favorite ? "Oznaczono jako ulubiony." : "Usunięto z ulubionych.";
}

export function qrPayload(recipient: Recipient, amount?: number, title?: string): string {
  return `BANKSIM1|${recipient.accountNumber}|${recipient.currency}|${amount ?? ""}|${(title ?? recipient.templateTitle ?? "").slice(0, 60)}`;
}

export function updateRecipient(
  state: BankState,
  input: { clientId: string; recipientId: string; name?: string; accountNumber?: string; currency?: Currency; templateAmount?: number | null; templateTitle?: string; favorite?: boolean },
  now: Date = new Date(),
): string {
  const rec = (state.recipients ?? []).find((r) => r.id === input.recipientId && r.clientId === input.clientId);
  if (!rec) throw new Error("Nie znaleziono odbiorcy.");
  if (input.name != null) {
    const n = String(input.name).trim().slice(0, 80);
    if (n.length >= 2) rec.name = n;
  }
  if (input.accountNumber != null) {
    const n = String(input.accountNumber).trim().slice(0, 60);
    if (n.length >= 5) rec.accountNumber = n;
  }
  if (input.currency && CURRENCIES.includes(input.currency)) rec.currency = input.currency;
  if (input.templateAmount !== undefined) rec.templateAmount = input.templateAmount != null ? Math.round(Number(input.templateAmount)) : null;
  if (input.templateTitle != null) rec.templateTitle = String(input.templateTitle).trim().slice(0, 80);
  if (input.favorite !== undefined) rec.favorite = Boolean(input.favorite);
  return "Zaktualizowano odbiorcę.";
}

export function parseQrPayload(value: string): { accountNumber: string; currency: Currency; amount: number | null; title: string } {
  const parts = String(value ?? "").trim().split("|");
  if (parts[0] !== "BANKSIM1") throw new Error("Nieprawidłowy format QR (wersja).");
  if (parts.length < 3) throw new Error("Niekompletny kod QR.");
  const accountNumber = parts[1].trim();
  const currency = (parts[2] || "PLN") as Currency;
  if (!CURRENCIES.includes(currency)) throw new Error("Nieznana waluta w kodzie QR.");
  if (accountNumber.length < 5) throw new Error("Nieprawidłowy numer rachunku w kodzie QR.");
  const rawAmount = parts[3] ? Number(parts[3]) : NaN;
  const amount = Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.round(rawAmount) : null;
  if (parts[3] && (!Number.isFinite(rawAmount) || rawAmount < 0)) throw new Error("Nieprawidłowa kwota w kodzie QR.");
  const title = (parts[4] ?? "").slice(0, 60);
  return { accountNumber, currency, amount, title };
}

/* ------------------------------ UP-06 powiadomienia: komendy ------------------------------ */

export function setBudget(
  state: BankState,
  input: { clientId: string; category: string; currency?: string; amount: number },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Nieprawidłowa kwota budżetu.");
  const currency: Currency = (input.currency as Currency) || "PLN";
  const existing = (state.budgets ?? []).find((b) => b.clientId === client.id && b.category === input.category && (b.currency ?? "PLN") === currency);
  if (existing) {
    existing.amount = amount;
  } else {
    (state.budgets ??= []).unshift({ id: nid(state, "bud"), clientId: client.id, category: input.category, currency, amount, createdAt: now.toISOString() });
  }
  return "Budżet zapisany.";
}

export function setTxCategory(state: BankState, input: { txId: string; category: string; clientId?: string }, now: Date = new Date()): string {
  const tx = state.txs.find((t) => t.id === input.txId);
  if (!tx) throw new Error("Nie znaleziono transakcji.");
  tx.category = String(input.category ?? "inne").slice(0, 40);
  const acc = state.accounts.find((a) => a.id === tx.accountId);
  const client = acc ? state.clients.find((c) => c.id === acc.ownerId) : undefined;
  if (client) checkBudgets(state, client.id, now);
  return "Kategorię zapisano.";
}

export function checkBudgets(state: BankState, clientId: string, now: Date = new Date()): void {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) return;
  const month = now.toISOString().slice(0, 7);
  const budgets = (state.budgets ?? []).filter((b) => b.clientId === clientId);
  for (const b of budgets) {
    const currency = b.currency ?? "PLN";
    const accs = clientAccounts(state, client).filter((a) => (a.currency ?? "PLN") === currency && a.status !== "closed");
    const ids = new Set(accs.map((a) => a.id));
    const spent = state.txs
      .filter((t) => ids.has(t.accountId) && t.createdAt.startsWith(month) && t.amount < 0 && (t.category ?? "inne") === b.category)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    if (spent > b.amount) {
      notify(state, clientId, `budget:${clientId}:${b.category}:${currency}:${month}`, {
        kind: "budget",
        title: "Przekroczono budżet",
        body: `${b.category}: wydano ${(spent / 100).toFixed(2)} zł z ${(b.amount / 100).toFixed(2)} zł`,
        ref: b.category,
        day: warsawDay(now),
        now,
      });
    }
  }
}

export function markNotificationRead(state: BankState, input: { clientId: string; id: string }): string {
  const n = (state.notifications ?? []).find((x) => x.id === input.id && x.clientId === input.clientId);
  if (!n) throw new Error("Nie znaleziono powiadomienia.");
  n.read = true;
  return "Oznaczono jako przeczytane.";
}

export function markAllNotificationsRead(state: BankState, input: { clientId: string }): string {
  for (const n of state.notifications ?? []) if (n.clientId === input.clientId) n.read = true;
  return "Oznaczono wszystkie powiadomienia.";
}

/* ------------------------------ UP-09 reklamacje ------------------------------ */

export function submitComplaint(
  state: BankState,
  input: { clientId: string; txId: string; category: string; description: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const tx = state.txs.find((t) => t.id === input.txId);
  if (!tx || !clientAccounts(state, client).some((a) => a.id === tx.accountId)) throw new Error("Możesz zgłosić tylko własną transakcję.");
  const desc = String(input.description ?? "").trim().slice(0, 500);
  if (desc.length < 5) throw new Error("Opis musi mieć co najmniej 5 znaków.");
  const c: Complaint = {
    id: nid(state, "cmp"),
    clientId: client.id,
    txId: tx.id,
    category: String(input.category ?? "inne").slice(0, 40),
    description: desc,
    status: "submitted",
    workerId: "",
    managerId: "",
    decisionReason: "",
    refundAmount: 0,
    refundedTotal: 0,
    refundTxId: null,
    refundExecution: "none",
    history: [{ at: now.toISOString(), by: client.id, status: "submitted", note: "Zgłoszenie złożone." }],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  (state.complaints ??= []).unshift(c);
  notify(state, client.id, `complaint:${c.id}:submitted`, { kind: "complaint", title: "Złożono reklamację", body: `Sprawa ${c.id} – ${c.category}`, ref: c.id, day: warsawDay(now), now });
  return `Reklamacja ${c.id} złożona.`;
}

export function assignComplaint(state: BankState, input: { complaintId: string; workerId: string; note?: string }, now: Date = new Date()): string {
  const c = (state.complaints ?? []).find((x) => x.id === input.complaintId);
  if (!c) throw new Error("Nie znaleziono reklamacji.");
  if (c.status !== "submitted" && c.status !== "in_review") throw new Error("Nie można przypisać tej sprawy.");
  c.workerId = input.workerId;
  c.status = "in_review";
  c.updatedAt = now.toISOString();
  c.history.unshift({ at: now.toISOString(), by: input.workerId, status: "in_review", note: String(input.note ?? "Przypisano do pracownika.").slice(0, 200) });
  notify(state, c.clientId, `complaint:${c.id}:in_review`, { kind: "complaint", title: "Reklamacja w analizie", body: `Sprawa ${c.id} przypisana.`, ref: c.id, day: warsawDay(now), now });
  return "Reklamacja przypisana.";
}

export function recommendComplaint(state: BankState, input: { complaintId: string; workerId: string; refundAmount: number; note?: string }, now: Date = new Date()): string {
  const c = (state.complaints ?? []).find((x) => x.id === input.complaintId);
  if (!c) throw new Error("Nie znaleziono reklamacji.");
  if (c.status !== "in_review") throw new Error("Sprawa musi być w analizie.");
  const tx = state.txs.find((t) => t.id === c.txId);
  const max = tx ? Math.abs(tx.amount) : 0;
  const amt = Math.round(Number(input.refundAmount) || 0);
  if (amt < 0 || amt > max) throw new Error(`Kwota zwrotu musi być od 0 do ${(max / 100).toFixed(2)} zł.`);
  c.refundAmount = amt;
  c.status = "awaiting_decision";
  c.updatedAt = now.toISOString();
  c.history.unshift({ at: now.toISOString(), by: input.workerId, status: "awaiting_decision", note: String(input.note ?? `Rekomendacja: zwrot ${(amt / 100).toFixed(2)} zł`).slice(0, 200) });
  return "Rekomendacja przekazana menedżerowi.";
}

export function decideComplaint(state: BankState, input: { complaintId: string; managerId: string; approve: boolean; reason: string; refundAmount?: number }, now: Date = new Date()): string {
  const c = (state.complaints ?? []).find((x) => x.id === input.complaintId);
  if (!c) throw new Error("Nie znaleziono reklamacji.");
  if (c.status !== "awaiting_decision") throw new Error("Sprawa nie oczekuje decyzji.");
  const reason = String(input.reason ?? "").trim().slice(0, 300);
  if (reason.length < 3) throw new Error("Podaj uzasadnienie decyzji (min. 3 znaki).");
  c.managerId = input.managerId;
  c.decisionReason = reason;
  c.updatedAt = now.toISOString();
  if (!input.approve) {
    c.status = "rejected";
    c.history.unshift({ at: now.toISOString(), by: input.managerId, status: "rejected", note: reason });
    notify(state, c.clientId, `complaint:${c.id}:rejected`, { kind: "complaint", title: "Reklamacja odrzucona", body: reason, ref: c.id, day: warsawDay(now), now });
    return "Reklamacja odrzucona.";
  }
  const tx = state.txs.find((t) => t.id === c.txId);
  const max = tx ? Math.abs(tx.amount) : 0;
  const remaining = max - (c.refundedTotal ?? 0);
  let amt = input.refundAmount !== undefined ? Math.round(Number(input.refundAmount)) : c.refundAmount;
  if (!Number.isSafeInteger(amt) || amt < 0 || amt > remaining) throw new Error("Kwota zwrotu przekracza możliwą do zwrotu.");
  if (amt > 0) {
    const clientAcc = state.accounts.find((a) => a.id === tx?.accountId);
    const bankAcc = bankOperatingAccount(state);
    if (clientAcc) clientAcc.balance += amt;
    bankAcc.balance -= amt;
    const at = now.toISOString();
    const txId = nid(state, "tx");
    if (clientAcc) addTx(state, { accountId: clientAcc.id, type: "complaint_refund", amount: amt, title: `Zwrot z reklamacji ${c.id}`, counterparty: "BankSawrk", createdAt: at, ref: c.id });
    addTx(state, { accountId: bankAcc.id, type: "complaint_refund", amount: -amt, title: `Zwrot z reklamacji ${c.id}`, counterparty: clientAcc?.name ?? "Klient", createdAt: at, ref: c.id });
    c.refundTxId = txId;
    c.refundedTotal = (c.refundedTotal ?? 0) + amt;
    c.refundExecution = amt > 0 ? "done" : "none";
  }
  c.status = amt > 0 && amt === remaining ? "refunded" : "accepted";
  if (amt === 0) c.status = "accepted";
  c.history.unshift({ at: now.toISOString(), by: input.managerId, status: c.status, note: reason });
  notify(state, c.clientId, `complaint:${c.id}:decision`, { kind: "complaint", title: "Decyzja w sprawie reklamacji", body: `${c.status} · zwrot ${(amt / 100).toFixed(2)} zł`, ref: c.id, day: warsawDay(now), now });
  return amt > 0 ? `Reklamacja zaakceptowana. Zwrócono ${(amt / 100).toFixed(2)} zł.` : "Reklamacja zaakceptowana bez zwrotu.";
}

export function submitForeclosureComplaint(
  state: BankState,
  input: { clientId: string; loanId: string; description: string; managerId: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error("Nie znaleziono kredytu.");
  const desc = String(input.description ?? "").trim().slice(0, 500);
  if (desc.length < 5) throw new Error("Opis musi mieć co najmniej 5 znaków.");
  const c: Complaint = {
    id: nid(state, "cmp"),
    clientId: client.id,
    txId: loan.id,
    category: "windykacja",
    description: desc,
    status: "submitted",
    workerId: input.managerId,
    managerId: "",
    decisionReason: "",
    refundAmount: 0,
    refundedTotal: 0,
    refundTxId: null,
    refundExecution: "none",
    history: [{ at: now.toISOString(), by: client.id, status: "submitted", note: "Reklamacja windykacji złożona." }],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  (state.complaints ??= []).unshift(c);
  notify(state, client.id, `complaint:${c.id}:submitted`, { kind: "complaint", title: "Złożono reklamację windykacji", body: `Sprawa ${c.id}`, ref: c.id, day: warsawDay(now), now });
  return `Reklamacja windykacji ${c.id} złożona.`;
}

export function decideForeclosureComplaint(
  state: BankState,
  input: { complaintId: string; adminId: string; approve: boolean; reason: string; fineAmount: number; managerId?: string },
  now: Date = new Date(),
): string {
  const c = (state.complaints ?? []).find((x) => x.id === input.complaintId);
  if (!c || c.category !== "windykacja") throw new Error("Nie znaleziono reklamacji windykacji.");
  const reason = String(input.reason ?? "").trim().slice(0, 300);
  if (reason.length < 3) throw new Error("Podaj uzasadnienie decyzji (min. 3 znaki).");
  const client = state.clients.find((x) => x.id === c.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const clientAcc = clientAccounts(state, client).find((a) => (a.currency ?? "PLN") === "PLN") ?? clientAccounts(state, client)[0];
  if (!clientAcc) throw new Error("Brak konta klienta.");
  const managerId = input.managerId || c.workerId;
  const managerStaff = state.staff.find((s) => s.id === managerId);
  const managerAcc = managerStaff ? state.accounts.find((a) => a.id === managerStaff.accountId) : undefined;
  c.managerId = managerId;
  c.decisionReason = reason;
  c.updatedAt = now.toISOString();
  if (!input.approve) {
    c.status = "rejected";
    c.history.unshift({ at: now.toISOString(), by: input.adminId, status: "rejected", note: reason });
    return "Reklamacja windykacji odrzucona.";
  }
  const fine = Math.round(Number(input.fineAmount) || 0);
  if (fine <= 0) throw new Error("Kwota grzywny musi być dodatnia.");
  if (!managerAcc) throw new Error("Nie znaleziono konta menedżera.");
  if (managerAcc.balance < fine) throw new Error("Brak środków na koncie menedżera.");
  managerAcc.balance -= fine;
  clientAcc.balance += fine;
  addTx(state, { accountId: managerAcc.id, type: "fee", amount: -fine, title: `Grzywna za windykację ${c.id}`, counterparty: client.name, createdAt: now.toISOString() });
  addTx(state, { accountId: clientAcc.id, type: "fee", amount: fine, title: `Grzywna za windykację ${c.id}`, counterparty: "BankSawrk", createdAt: now.toISOString() });
  c.status = "refunded";
  c.history.unshift({ at: now.toISOString(), by: input.adminId, status: "refunded", note: reason });
  audit(state, { actorId: input.adminId, actorRole: "admin", action: "foreclosure_complaint_approved", target: c.id, result: "ok", reason, ref: c.txId, now });
  return `Reklamacja windykacji uznana. Grzywna ${(fine / 100).toFixed(2)} zł przelana na konto klienta.`;
}

/* ------------------------------ UP-14 zgłoszenia obsługi ------------------------------ */

export function createServiceTicket(
  state: BankState,
  input: { clientId: string; category: string; subject: string; description: string; process?: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const subject = String(input.subject ?? "").trim().slice(0, 120);
  if (subject.length < 3) throw new Error("Podaj temat zgłoszenia (min. 3 znaki).");
  const number = (state.serviceTickets ?? []).length + 1001;
  const t: ServiceTicket = {
    id: nid(state, "tkt"),
    number,
    clientId: client.id,
    category: String(input.category ?? "inne").slice(0, 40),
    subject,
    description: String(input.description ?? "").trim().slice(0, 500),
    process: String(input.process ?? "").slice(0, 80),
    status: "new",
    assignedTo: "",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    history: [{ at: now.toISOString(), by: client.id, status: "new", note: "Zgłoszenie utworzone." }],
  };
  (state.serviceTickets ??= []).unshift(t);
  return `Zgłoszenie nr ${t.number} utworzone.`;
}

export function assignServiceTicket(state: BankState, input: { ticketId: string; staffId: string; note?: string }, now: Date = new Date()): string {
  const t = (state.serviceTickets ?? []).find((x) => x.id === input.ticketId);
  if (!t) throw new Error("Nie znaleziono zgłoszenia.");
  t.assignedTo = input.staffId;
  t.status = "assigned";
  t.updatedAt = now.toISOString();
  t.history.unshift({ at: now.toISOString(), by: input.staffId, status: "assigned", note: String(input.note ?? "Przypisano.").slice(0, 200) });
  return "Zgłoszenie przypisane.";
}

export function updateServiceTicket(state: BankState, input: { ticketId: string; staffId: string; status: ServiceTicket["status"]; note?: string }, now: Date = new Date()): string {
  const t = (state.serviceTickets ?? []).find((x) => x.id === input.ticketId);
  if (!t) throw new Error("Nie znaleziono zgłoszenia.");
  t.status = input.status;
  t.updatedAt = now.toISOString();
  t.history.unshift({ at: now.toISOString(), by: input.staffId, status: input.status, note: String(input.note ?? "").slice(0, 200) });
  return "Status zgłoszenia zaktualizowany.";
}

/* ------------------------------ UP-13 zmiany kasjerskie ------------------------------ */

export function openTellerShift(state: BankState, input: { tellerId: string; tellerName: string; openingBalance: number }, now: Date = new Date()): string {
  const existing = (state.tellerShifts ?? []).find((s) => s.tellerId === input.tellerId && s.status === "open");
  if (existing) throw new Error("Masz już otwartą zmianę.");
  const opening = Math.round(Number(input.openingBalance));
  if (!Number.isSafeInteger(opening) || opening < 0) throw new Error("Nieprawidłowe saldo początkowe zmiany.");
  const shift: TellerShift = {
    id: nid(state, "shf"),
    tellerId: input.tellerId,
    tellerName: input.tellerName,
    openedAt: now.toISOString(),
    openingBalance: opening,
    cashIn: 0,
    cashOut: 0,
    expectedBalance: opening,
    countedBalance: null,
    difference: 0,
    note: "",
    status: "open",
    closedAt: null,
    managerApproved: false,
  };
  (state.tellerShifts ??= []).unshift(shift);
  audit(state, { actorId: input.tellerId, actorRole: "teller", action: "teller_shift_open", target: shift.id, result: "ok", now });
  return `Otwarto zmianę ${shift.id}.`;
}

export function closeTellerShift(state: BankState, input: { shiftId: string; countedBalance: number; note?: string }, now: Date = new Date()): string {
  const shift = (state.tellerShifts ?? []).find((s) => s.id === input.shiftId);
  if (!shift || shift.status !== "open") throw new Error("Nie znaleziono otwartej zmiany.");
  const counted = Math.round(Number(input.countedBalance));
  if (!Number.isSafeInteger(counted) || counted < 0) throw new Error("Nieprawidłowa kwota policzona.");
  shift.expectedBalance = shift.openingBalance + shift.cashIn - shift.cashOut;
  shift.countedBalance = counted;
  shift.difference = counted - shift.expectedBalance;
  shift.note = String(input.note ?? "").slice(0, 300);
  shift.status = "closed";
  shift.closedAt = now.toISOString();
  audit(state, { actorId: shift.tellerId, actorRole: "teller", action: "teller_shift_close", target: shift.id, result: "ok", reason: shift.note, now });
  return shift.difference === 0 ? "Zmiana zamknięta bez różnicy." : `Zmiana zamknięta. Różnica: ${(shift.difference / 100).toFixed(2)} zł.`;
}

export function approveTellerShift(state: BankState, input: { shiftId: string; managerId: string }): string {
  const shift = (state.tellerShifts ?? []).find((s) => s.id === input.shiftId);
  if (!shift) throw new Error("Nie znaleziono zmiany.");
  shift.managerApproved = true;
  return "Zatwierdzono zamknięcie zmiany.";
}

/* ------------------------------ UP-15 audyt ------------------------------ */

export function audit(
  state: BankState,
  input: { actorId: string; actorRole: string; action: string; target: string; result: string; reason?: string; ref?: string; now?: Date },
): void {
  const now = input.now ?? new Date();
  (state.auditLog ??= []).unshift({
    id: nid(state, "aud"),
    at: now.toISOString(),
    bankAt: now.toISOString(),
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    target: input.target,
    result: input.result,
    reason: input.reason ?? "",
    ref: input.ref ?? "",
  });
  if ((state.auditLog?.length ?? 0) > 5000) state.auditLog = state.auditLog!.slice(0, 5000);
}

/* ------------------------------ UP-16 dashboard ------------------------------ */

export function bankDashboard(state: BankState, now: Date = new Date()) {
  const clients = state.clients.length;
  const accounts = state.accounts.filter((a) => a.ownerType === "client").length;
  const deposits = state.deposits.filter((d) => d.status === "active");
  const loans = state.loans.filter((l) => l.status === "approved");
  const overdue = state.loans.flatMap((l) => l.installments).filter((i) => i.status === "overdue");
  const cashPoints = state.cashPoints ?? [];
  const store = state.accounts.find((a) => a.ownerType === "store");
  const bankAcc = state.accounts.find((a) => a.ownerType === "bank");
  const cardSales = state.cardSales ?? [];
  const feeIncome = cardSales.filter((s) => (s.gross ?? 0) > 0).reduce((x, s) => x + (s.fee ?? 0), 0);
  const cardRefunds = cardSales.filter((s) => (s.gross ?? 0) < 0).reduce((x, s) => x + (s.fee ?? 0), 0);
  return {
    asOf: now.toISOString(),
    clients,
    accounts,
    cash: {
      vault: cashPoints.find((p) => p.kind === "vault")?.balance ?? 0,
      branch: cashPoints.find((p) => p.kind === "branch")?.balance ?? 0,
      atm: cashPoints.find((p) => p.kind === "atm")?.balance ?? 0,
    },
    storeBalance: store?.balance ?? 0,
    bankOperatingBalance: bankAcc?.balance ?? 0,
    depositsValue: deposits.reduce((s, d) => s + d.amount, 0),
    depositsCount: deposits.length,
    loansValue: loans.reduce((s, l) => s + l.amount, 0),
    loansCount: loans.length,
    overdueCount: overdue.length,
    overdueValue: overdue.reduce((s, i) => s + i.total, 0),
    cardFeeIncome: feeIncome + cardRefunds,
    cardSalesCount: cardSales.filter((s) => (s.gross ?? 0) > 0).length,
    ticketsOpen: (state.serviceTickets ?? []).filter((t) => t.status !== "resolved" && t.status !== "cancelled").length,
    complaintsOpen: (state.complaints ?? []).filter((c) => c.status !== "rejected" && c.status !== "refunded" && c.status !== "accepted").length,
  };
}

/* ------------------------------ UP-18 saldo firmy (odczyt) ------------------------------ */

export function companyBalance(state: BankState): { balance: number; currency: string; asOf: string } {
  const store = state.accounts.find((a) => a.ownerType === "store");
  if (!store) throw new Error("Nie znaleziono konta firmowego sklepu.");
  return { balance: store.balance, currency: store.currency ?? "PLN", asOf: bankNow(state).toISOString() };
}

/* ------------------------------ UP-18/UP-07 powiadomienia low balance ------------------------------ */

export function checkLowBalance(state: BankState, now: Date = new Date()): void {
  for (const a of state.accounts) {
    if (a.ownerType !== "client" || a.status !== "active") continue;
    if (a.balance < 10000) {
      notify(state, a.ownerId, `lowbal:${a.id}:${warsawDay(now)}`, { kind: "low_balance", title: "Niski stan salda", body: `Saldo konta ${a.number}: ${(a.balance / 100).toFixed(2)} zł`, ref: a.id, day: warsawDay(now), now });
    }
  }
}

/* ------------------------------ opłaty cykliczne ------------------------------ */

export function processRecurringFees(state: BankState, now: Date = new Date()): string[] {
  const notes: string[] = [];
  const currentMonth = monthKey(now);
  for (const acc of state.accounts) {
    if (acc.ownerType !== "client" || acc.status !== "active" || (acc.currency ?? "PLN") !== "PLN") continue;
    const created = new Date(acc.createdAt);
    // przetwarzaj miesiące od miesiąca utworzenia konta do poprzedniego miesiąca
    let y = created.getFullYear();
    let m = created.getMonth();
    const endY = now.getFullYear();
    const endM = now.getMonth();
    let guard = 0;
    while ((y < endY || (y === endY && m < endM)) && guard < 24) {
      guard += 1;
      const monthStr = `${y}-${String(m + 1).padStart(2, "0")}`;
      const id = `fee_${acc.id}_${monthStr}`;
      if (!(state.fees ?? []).some((f) => f.id === id)) {
        const tariff = activeTariff(state, new Date(y, m + 1, 0, 23, 59, 59));
        const fee = Math.round(Number(tariff.monthlyFee) || 0);
        const at = new Date(y, m + 1, 0, 23, 59, 59).toISOString();
        if (fee <= 0) {
          (state.fees ??= []).unshift({ id, accountId: acc.id, month: monthStr, amount: 0, status: "charged", note: "Opłata 0 (taryfa domyślna).", createdAt: now.toISOString() });
        } else if (acc.balance >= fee) {
          acc.balance -= fee;
          const bankAcc = bankOperatingAccount(state);
          bankAcc.balance += fee;
          addTx(state, { accountId: acc.id, type: "fee", amount: -fee, title: `Opłata miesięczna pakietu – ${monthStr}`, counterparty: "BankSawrk", createdAt: at });
          addTx(state, { accountId: bankAcc.id, type: "fee", amount: fee, title: `Opłata miesięczna – ${acc.name}`, counterparty: acc.name, createdAt: at });
          (state.fees ??= []).unshift({ id, accountId: acc.id, month: monthStr, amount: fee, status: "charged", note: "Pobrano.", createdAt: now.toISOString() });
          notify(state, acc.ownerId, `fee:${acc.id}:${monthStr}`, { kind: "fee", title: "Pobrano opłatę miesięczną", body: `${(fee / 100).toFixed(2)} zł za ${monthStr}`, ref: acc.id, day: monthStr + "-01", now });
          notes.push(`Pobrano opłatę miesięczną z konta ${acc.id} za ${monthStr}.`);
        } else {
          (state.fees ??= []).unshift({ id, accountId: acc.id, month: monthStr, amount: fee, status: "skipped", note: "Brak środków – opłata niepobrana.", createdAt: now.toISOString() });
          notes.push(`Nie pobrano opłaty miesięcznej z konta ${acc.id} za ${monthStr} (brak środków).`);
        }
      }
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
  }
  return notes;
}

/** Oczekujące Wypłaty/wnioski — pomocnicze podsumowania statystyk. */
export function managerStats(state: BankState) {
  const pending = state.loans.filter((l) => l.status === "pending");
  const approved = state.loans.filter((l) => l.status === "approved" || l.status === "paid");
  const rejected = state.loans.filter((l) => l.status === "rejected");
  const installments = state.loans.flatMap((l) => l.installments);
  const overdue = installments.filter((i) => i.status === "overdue");
  return {
    loansTotal: state.loans.length,
    pending: pending.length,
    approvedCount: approved.length,
    rejectedCount: rejected.length,
    approvedValue: approved.reduce((s, l) => s + l.amount, 0),
    overdueCount: overdue.length,
    overdueValue: overdue.reduce((s, i) => s + i.total, 0),
    depositsValue: state.deposits.filter((d) => d.status === "active").reduce((s, d) => s + d.amount, 0),
    depositsCount: state.deposits.filter((d) => d.status === "active").length,
    clientsCount: state.clients.length,
    accountsCount: state.accounts.filter((a) => a.ownerType === "client").length,
  };
}

export { digits };
