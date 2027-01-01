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
}

export interface BankAdmin {
  id: string;
  name: string;
  login: string;
  password: string;
}

export type AccountOwnerType = "client" | "store" | "bank" | "tax";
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
  status: "settled" | "discrepancy";
  note: string;
  txId: string | null;
  createdAt: string;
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
}

export type TxType =
  | "transfer_out"
  | "transfer_in"
  | "code_pay"
  | "code_receive"
  | "card_fee"
  | "exchange_out"
  | "exchange_in"
  | "cash_settlement"
  | "cash_deposit"
  | "cash_withdraw"
  | "loan_disbursement"
  | "loan_installment"
  | "loan_repay"
  | "deposit_open"
  | "deposit_close"
  | "salary"
  | "tax"
  | "invoice_pay"
  | "invoice_receive"
  | "standing"
  | "scheduled";

export const TX_LABEL: Record<TxType, string> = {
  transfer_out: "Przelew wychodzący",
  transfer_in: "Przelew przychodzący",
  code_pay: "Płatność kartą / kodem",
  code_receive: "Wpływ z płatności",
  card_fee: "Prowizja kartowa",
  exchange_out: "Wymiana walut – sprzedaż",
  exchange_in: "Wymiana walut – kupno",
  cash_settlement: "Wpłata gotówkowa – rozliczenie kasy",
  cash_deposit: "Wpłata gotówkowa",
  cash_withdraw: "Wypłata gotówkowa",
  loan_disbursement: "Wypłata kredytu",
  loan_installment: "Rata kredytu",
  loan_repay: "Wcześniejsza spłata",
  deposit_open: "Otwarcie lokaty",
  deposit_close: "Zamknięcie lokaty",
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
}

export interface Loan {
  id: string;
  clientId: string;
  accountId: string;
  kind: LoanKind;
  amount: number;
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
  status: "pending" | "approved" | "rejected" | "paid";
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
  taxes: TaxBill[];
  salaries: SalaryOrder[];
  kasaLinks: KasaLink[];
  payoutOrders: PayoutOrder[];
  checkoutOrders?: Record<string, CheckoutOrder>;
  invoices: Invoice[];
  scheduled: ScheduledTransfer[];
  standing: StandingOrder[];
  tariffs?: Tariff[];
  offers?: ProductOffer[];
  exchanges?: ExchangeRecord[];
  cardSales?: CardSale[];
  cardReports?: CardReport[];
  cashSettlements?: CashSettlement[];
  clock: BankClock;
  seq: number;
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
  input: { fromAccountId: string; toNumber: string; amount: number; title: string },
  now: Date = new Date(),
): string {
  const from = state.accounts.find((a) => a.id === input.fromAccountId);
  if (!from) throw new Error("Nie znaleziono konta źródłowego.");
  assertActive(from);
  const to = accountByNumber(state, input.toNumber);
  if (!to) throw new Error("Nie znaleziono konta o podanym numerze.");
  if (to.id === from.id) throw new Error("Nie można przelać na to samo konto.");
  assertActive(to);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę przelewu.");
  if (amount > from.balance) throw new Error(`Brak środków. Na koncie jest ${(from.balance / 100).toFixed(2)} zł.`);
  if (from.dailyLimit !== null) {
    const used = outgoingToday(state, from.id, dayKey(now));
    if (used + amount > from.dailyLimit) {
      throw new Error(`Przekroczony dzienny limit obciążeń konta (${(from.dailyLimit / 100).toFixed(2)} zł, wykorzystano ${(used / 100).toFixed(2)} zł).`);
    }
  }
  const title = String(input.title ?? "").trim().slice(0, 80) || "Przelew";
  const at = now.toISOString();
  from.balance -= amount;
  to.balance += amount;
  addTx(state, { accountId: from.id, type: "transfer_out", amount: -amount, title, counterparty: `${to.name} · ${to.number}`, createdAt: at });
  addTx(state, { accountId: to.id, type: "transfer_in", amount, title, counterparty: `${from.name} · ${from.number}`, createdAt: at });
  return `Przelew natychmiastowy ${(amount / 100).toFixed(2)} zł wykonany.`;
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
  const title = (input.title || `Płatność kodem ${pc.code}`).slice(0, 80);
  addTx(state, { accountId: acc.id, type: "code_pay", amount: -pc.amount, title, counterparty: merchant.name, createdAt: at });
  addTx(state, { accountId: merchant.id, type: "code_receive", amount: pc.amount, title, counterparty: `${client.name} · ${acc.number}`, createdAt: at });
  return `Zapłacono ${(pc.amount / 100).toFixed(2)} zł kodem.`;
}

/* ------------------------------ płatność kartą (kasa) ------------------------------ */

export function payByCard(
  state: BankState,
  input: { cardNumber?: string; barcode?: string; pin?: string; amount: number; title?: string; receiptId?: string },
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
  return { message: `Zapłacono kartą ${(amount / 100).toFixed(2)} zł.`, clientName: client?.name ?? acc.name, amount };
}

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
  input: { clientId: string; accountId: string; amount: number; months: number },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = canUseAccountForClient(state, client, input.accountId);
  assertActive(acc);
  const offer = activeDepositOffer(state, input.months, now) ?? DEPOSIT_RATES.find((o) => o.months === input.months);
  if (!offer) throw new Error("Wybierz dostępny okres lokaty.");
  const amount = Math.round(Number(input.amount));
  const min = "minAmount" in offer ? Number(offer.minAmount) : 10000;
  if (!Number.isFinite(amount) || amount < min) throw new Error(`Minimalna kwota lokaty to ${(min / 100).toFixed(2)} zł.`);
  if (amount > acc.balance) throw new Error("Brak środków na koncie.");
  acc.balance -= amount;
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
  const rate = Number(input.requestedRatePercent);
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
  const offer = activeLoanOffer(state, kind, amount, months, now);
  state.loans.unshift({
    id: nid(state, "krd"),
    clientId: client.id,
    accountId: acc.id,
    kind,
    amount,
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

/** Automatyczne pobranie rat, których termin już minął (lub mija dziś). */
export function chargeDueInstallments(state: BankState, now: Date = new Date()): string[] {
  const notes: string[] = [];
  for (const loan of state.loans) {
    if (loan.status !== "approved") continue;
    const acc = state.accounts.find((a) => a.id === loan.accountId);
    if (!acc) continue;
    for (const inst of loan.installments) {
      if (inst.status === "paid") continue;
      if (Date.parse(inst.dueDate) > now.getTime()) continue;
      if (acc.status === "active" && acc.balance >= inst.total) {
        acc.balance -= inst.total;
        inst.status = "paid";
        inst.paidAt = now.toISOString();
        inst.paidAmount = inst.total;
        addTx(state, {
          accountId: acc.id,
          type: "loan_installment",
          amount: -inst.total,
          title: `Rata ${inst.no}/${loan.months} – ${LOAN_LABEL[loan.kind].toLowerCase()} nr ${loan.id}`,
          counterparty: "BankSawrk",
          createdAt: now.toISOString(),
        });
        notes.push(`Pobrano ratę ${inst.no} (${(inst.total / 100).toFixed(2)} zł) z kredytu ${loan.id}.`);
      } else {
        inst.status = "overdue";
      }
    }
    if (loan.installments.length > 0 && loan.installments.every((i) => i.status === "paid")) {
      loan.status = "paid";
      notes.push(`Kredyt ${loan.id} został w pełni spłacony.`);
    }
  }
  return notes;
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
  acc.balance -= pay;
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
  const pass = password.length >= 4 ? password : "bank123";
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
  if (input.password !== undefined && String(input.password).length >= 4) c.password = String(input.password);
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
    pin: uniquePin(state),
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
  state.staff.push({ id: nid(state, "st"), name, role: input.role === "manager" ? "manager" : "teller", pin, accountId: account.id });
  return `Pracownik banku ${name} (${input.role === "manager" ? "menedżer" : "pracownik"}) dodany. PIN: ${pin}. Konto osobiste do wynagrodzeń: ${account.number}.`;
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
  if (input.kind === "deposit") {
    acc.balance += amount;
    addTx(state, { accountId: acc.id, type: "cash_deposit", amount, title: "Wpłata gotówkowa w placówce", counterparty: "BankSawrk – placówka", createdAt: now.toISOString() });
    return `Wpłacono ${(amount / 100).toFixed(2)} zł gotówką na konto.`;
  }
  if (amount > acc.balance) throw new Error("Brak środków na koncie klienta.");
  acc.balance -= amount;
  addTx(state, { accountId: acc.id, type: "cash_withdraw", amount: -amount, title: "Wypłata gotówkowa w placówce", counterparty: "BankSawrk – placówka", createdAt: now.toISOString() });
  return `Wypłacono ${(amount / 100).toFixed(2)} zł gotówką z konta.`;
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
    from.balance -= s.amount;
    to.balance += s.amount;
    const at = now.toISOString();
    addTx(state, { accountId: from.id, type: "scheduled", amount: -s.amount, title: s.title, counterparty: `${to.name} · ${to.number}`, createdAt: at });
    addTx(state, { accountId: to.id, type: "scheduled", amount: s.amount, title: s.title, counterparty: `${from.name} · ${from.number}`, createdAt: at });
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
      from.balance -= so.amount;
      to.balance += so.amount;
      const at = now.toISOString();
      addTx(state, { accountId: from.id, type: "standing", amount: -so.amount, title: `${so.title} (zlecenie stałe)`, counterparty: `${to.name} · ${to.number}`, createdAt: at });
      addTx(state, { accountId: to.id, type: "standing", amount: so.amount, title: `${so.title} (zlecenie stałe)`, counterparty: `${from.name} · ${from.number}`, createdAt: at });
      notes.push(`Zlecenie stałe: ${so.title} (${(so.amount / 100).toFixed(2)} zł).`);
    }
    so.nextDate = dayKey(addMonths(new Date(`${so.nextDate}T12:00:00`), 1));
  }
  return notes;
}

/** Automaty banku: wygaszenie kodów, raty, zlecenia, liczniki kart. Liczone wg zegara banku. */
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
  notes.push(...chargeDueInstallments(state, now));
  notes.push(...processScheduled(state, now));
  processCardReports(state, now);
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
  };
}

/** Taryfa obowiązująca w danym czasie bankowym (najnowsza wersja z effectiveFrom <= czas). */
export function activeTariff(state: BankState, now: Date = new Date()): Tariff {
  const list = state.tariffs?.length ? state.tariffs : [defaultTariff(now)];
  const eligible = list
    .filter((t) => Date.parse(t.effectiveFrom) <= now.getTime())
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
  };
  list.push(tariff);
  return `Taryfa wersja ${version} zapisana (od ${tariff.effectiveFrom.slice(0, 10)}).`;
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
  input: { storeId: string; day: string; cashIn: number; refunds: number },
  now: Date = new Date(),
): CashSettlement {
  const storeId = String(input.storeId ?? "");
  const day = String(input.day ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !storeId || storeId.length > 100) throw new Error("Nieprawidłowe dane rozliczenia gotówki.");
  const cashIn = Math.round(Number(input.cashIn));
  const refunds = Math.round(Number(input.refunds));
  if (!Number.isSafeInteger(cashIn) || !Number.isSafeInteger(refunds) || cashIn < 0 || refunds < 0) throw new Error("Nieprawidłowe kwoty rozliczenia gotówki.");
  const id = `cash_${storeId}_${day}`;
  const prior = state.cashSettlements?.find((s) => s.id === id);
  if (prior) return prior;
  if (warsawEndOfDay(day).getTime() > now.getTime()) throw new Error("Rozliczenie gotówki jest możliwe dopiero po 23:59 danego dnia (czas banku).");
  const store = state.accounts.find((a) => a.ownerType === "store" && a.ownerId === storeId);
  if (!store) throw new Error("Brak konta firmowego tego sklepu w banku.");
  const amount = cashIn - refunds;
  const at = warsawEndOfDay(day).toISOString();
  let txId: string | null = null;
  let status: CashSettlement["status"] = "settled";
  let note = "";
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
    store.balance += amount;
    const tx: Omit<Tx, "id" | "status"> = {
      accountId: store.id,
      type: "cash_settlement",
      amount,
      title,
      counterparty: "KasaSklep – rozliczenie gotówki",
      createdAt: at,
    };
    state.txs.unshift({ ...tx, id: nid(state, "tx"), status: "done" });
    txId = state.txs[0].id;
    note = "Gotówka wpłacona na konto firmowe sklepu automatycznie o 23:59.";
  }
  const record: CashSettlement = {
    id,
    storeId,
    day,
    cashIn,
    refunds,
    amount,
    status,
    note,
    txId,
    createdAt: now.toISOString(),
  };
  (state.cashSettlements ??= []).unshift(record);
  return record;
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
