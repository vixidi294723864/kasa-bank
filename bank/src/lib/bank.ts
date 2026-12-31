// Logika banku: typy i operacje na stanie banku (bez UI i bez sieci).
// Kwoty są w groszach (liczby całkowite). Każda operacja zmienia przekazany stan i zwraca komunikat.

export type Role = "client" | "teller" | "manager";

export interface Client {
  id: string;
  name: string;
  email: string;
  password: string;
  pin: string;
  phone: string;
}

export interface BankStaff {
  id: string;
  name: string;
  role: "teller" | "manager";
  pin: string;
  /** Konto osobiste pracownika banku (na nie wpływa wynagrodzenie). */
  accountId: string;
}

export type AccountOwnerType = "client" | "staff" | "store" | "bank" | "tax";

export interface Account {
  id: string;
  ownerId: string;
  ownerType: AccountOwnerType;
  kind: "personal" | "business";
  name: string;
  /** 26 cyfr bez spacji. */
  number: string;
  balance: number;
  createdAt: string;
}

export interface BankCard {
  id: string;
  accountId: string;
  clientId: string;
  /** 16 cyfr bez spacji. */
  number: string;
  /** Unikalny 13-cyfrowy kod kreskowy (EAN-13) do wydruku. */
  barcode: string;
  pin: string;
  limitSingle: number;
  limitDaily: number;
  active: boolean;
  createdAt: string;
  /** Suma płatności kartą z dzisiejszego dnia (grosze). */
  spentToday: number;
  spentDay: string;
}

export type TxType =
  | "transfer_out"
  | "transfer_in"
  | "code_pay"
  | "code_receive"
  | "cash_deposit"
  | "cash_withdraw"
  | "loan_disbursement"
  | "loan_installment"
  | "loan_repay"
  | "deposit_open"
  | "deposit_close"
  | "salary"
  | "tax";

export const TX_LABEL: Record<TxType, string> = {
  transfer_out: "Przelew wychodzący",
  transfer_in: "Przelew przychodzący",
  code_pay: "Płatność kodem",
  code_receive: "Wpływ z płatności kodem",
  cash_deposit: "Wpłata gotówkowa",
  cash_withdraw: "Wypłata gotówkowa",
  loan_disbursement: "Wypłata kredytu",
  loan_installment: "Rata kredytu",
  loan_repay: "Wcześniejsza spłata",
  deposit_open: "Otwarcie lokaty",
  deposit_close: "Zamknięcie lokaty",
  salary: "Wynagrodzenie",
  tax: "Podatek",
};

export interface Tx {
  id: string;
  accountId: string;
  type: TxType;
  /** Dodatnia = wpływ, ujemna = obciążenie. */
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
}

export type LoanKind = "loan" | "credit" | "mortgage";

export const LOAN_LABEL: Record<LoanKind, string> = {
  loan: "Pożyczka",
  credit: "Kredyt",
  mortgage: "Kredyt hipoteczny",
};

export const DEPOSIT_RATES: { months: number; ratePercent: number }[] = [
  { months: 3, ratePercent: 4 },
  { months: 6, ratePercent: 5 },
  { months: 12, ratePercent: 6.5 },
  { months: 24, ratePercent: 7 },
];

/** Oprocentowanie kredytu w zależności od rodzaju (rocznie). */
export const LOAN_RATES: Record<LoanKind, number> = {
  loan: 9.5,
  credit: 8,
  mortgage: 6.5,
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
  ratePercent: number;
  months: number;
  purpose: string;
  status: "pending" | "approved" | "rejected" | "paid";
  rejectReason: string;
  createdBy: string;
  createdAt: string;
  decidedBy: string;
  decidedAt: string | null;
  disbursedAt: string | null;
  installments: Installment[];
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
  id: string;
  source: "kasa";
  createdAt: string;
  period: string;
  status: "paid" | "partial" | "failed";
  items: PayoutItem[];
}

export interface KasaLink {
  /** Id pracownika sklepu w kasie. */
  staffId: string;
  staffName: string;
  /** Konto osobiste pracownika w banku. */
  accountId: string;
}

export interface BankState {
  version: number;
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
  /** Powiązania pracowników sklepu (kasy) z kontami w banku. */
  kasaLinks: KasaLink[];
  /** Zlecenia wypłat pracowników sklepu przesłane z kasy. */
  payoutOrders: PayoutOrder[];
  seq: number;
}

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

/* ------------------------------ przelewy ------------------------------ */

export function transfer(
  state: BankState,
  input: { fromAccountId: string; toNumber: string; amount: number; title: string },
  now: Date = new Date(),
): string {
  const from = state.accounts.find((a) => a.id === input.fromAccountId);
  if (!from) throw new Error("Nie znaleziono konta źródłowego.");
  const to = accountByNumber(state, input.toNumber);
  if (!to) throw new Error("Nie znaleziono konta o podanym numerze.");
  if (to.id === from.id) throw new Error("Nie można przelać na to samo konto.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę przelewu.");
  if (amount > from.balance) throw new Error(`Brak środków. Na koncie jest ${(from.balance / 100).toFixed(2)} zł.`);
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
  const acc = state.accounts.find((a) => a.id === input.accountId && a.ownerId === input.clientId);
  if (!acc) throw new Error("Nie znaleziono konta klienta.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę płatności.");
  if (amount > acc.balance) throw new Error("Brak środków na koncie na tę płatność.");
  // Aktywne kody klienta wygasają przy generowaniu nowego.
  for (const c of state.codes) {
    if (c.clientId === input.clientId && c.status === "active") c.status = "expired";
  }
  let code = "";
  for (let i = 0; i < 20; i += 1) {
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
  if (client.pin !== String(input.pin ?? "").trim()) throw new Error("Błędny PIN. Płatność odrzucona.");
  const acc = state.accounts.find((a) => a.id === pc.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  if (pc.amount > acc.balance) throw new Error("Brak środków na koncie.");
  const merchant = input.merchantNumber ? accountByNumber(state, input.merchantNumber) : storeAccount(state);
  if (!merchant) throw new Error("Nie znaleziono konta odbiorcy.");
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

/* ------------------------------ lokaty ------------------------------ */

export function depositInterest(d: Deposit, now: Date = new Date()): number {
  const start = Date.parse(d.openedAt);
  const end = Math.min(now.getTime(), Date.parse(d.closesAt));
  const days = Math.max(0, Math.floor((end - start) / 86400000));
  const fullDays = Math.max(1, Math.round((Date.parse(d.closesAt) - start) / 86400000));
  const daysCounted = d.status === "active" ? days : fullDays;
  return Math.round((d.amount * (d.ratePercent / 100) * daysCounted) / 365);
}

export function openDeposit(
  state: BankState,
  input: { clientId: string; accountId: string; amount: number; months: number },
  now: Date = new Date(),
): string {
  const acc = state.accounts.find((a) => a.id === input.accountId && a.ownerId === input.clientId);
  if (!acc) throw new Error("Nie znaleziono konta klienta.");
  const offer = DEPOSIT_RATES.find((o) => o.months === input.months);
  if (!offer) throw new Error("Wybierz dostępny okres lokaty.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 10000) throw new Error("Minimalna kwota lokaty to 100,00 zł.");
  if (amount > acc.balance) throw new Error("Brak środków na koncie.");
  acc.balance -= amount;
  state.deposits.unshift({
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
  });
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
    // Zerwanie: odsetki naliczone za faktyczny czas, w połowie stawki.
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
    list.push({
      no: i,
      dueDate: addMonths(start, i).toISOString(),
      principal,
      interest,
      total: principal + interest,
      status: "planned",
      paidAt: null,
      paidAmount: 0,
    });
  }
  return list;
}

export function submitLoan(
  state: BankState,
  input: { tellerId: string; clientId: string; accountId: string; kind: LoanKind; amount: number; months: number; purpose: string },
  now: Date = new Date(),
): string {
  const client = state.clients.find((c) => c.id === input.clientId);
  if (!client) throw new Error("Nie znaleziono klienta.");
  const acc = state.accounts.find((a) => a.id === input.accountId && a.ownerId === client.id);
  if (!acc) throw new Error("Wybierz konto klienta, na które wpłyną środki.");
  const rate = LOAN_RATES[input.kind];
  if (!rate) throw new Error("Wybierz rodzaj kredytu.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 50000) throw new Error("Minimalna kwota wniosku to 500,00 zł.");
  const months = Math.round(Number(input.months));
  if (!Number.isFinite(months) || months < 3 || months > 360) throw new Error("Okres spłaty musi być od 3 do 360 miesięcy.");
  const purpose = String(input.purpose ?? "").trim().slice(0, 120);
  if (purpose.length < 3) throw new Error("Podaj cel kredytu (min. 3 znaki).");
  state.loans.unshift({
    id: nid(state, "krd"),
    clientId: client.id,
    accountId: acc.id,
    kind: input.kind,
    amount,
    ratePercent: rate,
    months,
    purpose,
    status: "pending",
    rejectReason: "",
    createdBy: input.tellerId,
    createdAt: now.toISOString(),
    decidedBy: "",
    decidedAt: null,
    disbursedAt: null,
    installments: [],
  });
  return `Wniosek o ${LOAN_LABEL[input.kind].toLowerCase()} na ${(amount / 100).toFixed(2)} zł przekazany menedżerowi.`;
}

export function decideLoan(
  state: BankState,
  input: { managerId: string; loanId: string; approve: boolean; reason: string },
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
  return `Wniosek zatwierdzony. ${(loan.amount / 100).toFixed(2)} zł wpłynęło na konto klienta.`;
}

/** Automatyczne pobranie rat, których termin już minął (lub mija dziś). */
export function chargeDueInstallments(state: BankState, now: Date = new Date()): string[] {
  const notes: string[] = [];
  for (const loan of state.loans) {
    if (loan.status !== "approved") continue;
    const acc = state.accounts.find((a) => a.id === loan.accountId);
    if (!acc) continue;
    for (const inst of loan.installments) {
      if (inst.status !== "planned") continue;
      if (Date.parse(inst.dueDate) > now.getTime()) continue;
      if (acc.balance >= inst.total) {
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
        notes.push(`Rata ${inst.no} kredytu ${loan.id} jest zaległa – brak środków na koncie.`);
      }
    }
    if (loan.installments.length > 0 && loan.installments.every((i) => i.status === "paid")) {
      loan.status = "paid";
      notes.push(`Kredyt ${loan.id} został w pełni spłacony.`);
    }
  }
  return notes;
}

/** Wcześniejsza spłata: spłata pozostałego kapitału (bez przyszłych odsetek). */
export function repayLoanEarly(state: BankState, input: { loanId: string }, now: Date = new Date()): string {
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error("Nie znaleziono kredytu.");
  if (loan.status !== "approved") throw new Error("Ten kredyt nie jest aktywny.");
  const acc = state.accounts.find((a) => a.id === loan.accountId);
  if (!acc) throw new Error("Nie znaleziono konta.");
  const remaining = loan.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.principal, 0);
  if (remaining <= 0) throw new Error("Nie ma już nic do spłaty.");
  if (acc.balance < remaining) throw new Error(`Brak środków. Do wcześniejszej spłaty potrzeba ${(remaining / 100).toFixed(2)} zł.`);
  acc.balance -= remaining;
  for (const i of loan.installments) {
    if (i.status !== "paid") {
      i.status = "paid";
      i.paidAt = now.toISOString();
      i.paidAmount = i.principal;
    }
  }
  loan.status = "paid";
  addTx(state, {
    accountId: acc.id,
    type: "loan_repay",
    amount: -remaining,
    title: `Wcześniejsza spłata – ${LOAN_LABEL[loan.kind].toLowerCase()} nr ${loan.id}`,
    counterparty: "BankSawrk",
    createdAt: now.toISOString(),
  });
  return `Wcześniejsza spłata ${(remaining / 100).toFixed(2)} zł. Kredyt zamknięty bez przyszłych odsetek.`;
}

/* ------------------------------ gotówka w placówce ------------------------------ */

export function tellerCash(
  state: BankState,
  input: { tellerId: string; accountId: string; amount: number; kind: "deposit" | "withdraw" },
  now: Date = new Date(),
): string {
  const acc = state.accounts.find((a) => a.id === input.accountId && a.ownerType === "client");
  if (!acc) throw new Error("Wybierz konto klienta.");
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

/* ------------------------------ karty ------------------------------ */

export function setCardActive(
  state: BankState,
  input: { cardId: string; active: boolean; actorId: string },
): string {
  const card = state.cards.find((c) => c.id === input.cardId);
  if (!card) throw new Error("Nie znaleziono karty.");
  if (card.active === input.active) return input.active ? "Karta jest już aktywna." : "Karta jest już zablokowana.";
  card.active = input.active;
  return input.active ? "Karta odblokowana." : "Karta zablokowana.";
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
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę wynagrodzenia.");
  const bankAcc = bankOperatingAccount(state);
  if (bankAcc.balance < amount) throw new Error("Brak środków na rachunku operacyjnym banku.");
  const title = String(input.title ?? "").trim().slice(0, 80) || "Wynagrodzenie";
  const at = now.toISOString();
  bankAcc.balance -= amount;
  acc.balance += amount;
  addTx(state, { accountId: bankAcc.id, type: "salary", amount: -amount, title: `${title} – ${staff.name}`, counterparty: staff.name, createdAt: at });
  addTx(state, { accountId: acc.id, type: "salary", amount, title: `${title} – BankSawrk`, counterparty: "BankSawrk", createdAt: at });
  state.salaries.unshift({ id: nid(state, "wyn"), staffId: staff.id, amount, title, createdAt: at, paidAt: at });
  return `Wynagrodzenie ${(amount / 100).toFixed(2)} zł wypłacone na konto ${staff.name}.`;
}

/* ------------------------------ podatki ------------------------------ */

/** VAT z paragonów kasy (23% wliczone w cenę) za dany miesiąc. */
export function vatFromReceipts(receipts: { total: number; createdAt: string }[], month: string): { gross: number; vat: number; count: number } {
  const list = receipts.filter((r) => r.createdAt.startsWith(month));
  const gross = list.reduce((s, r) => s + (Number(r.total) || 0), 0);
  return { gross, vat: Math.round((gross * 23) / 123), count: list.length };
}

/** Dodaje/aktualizuje podatek VAT za miesiąc na podstawie paragonów kasy. */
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
  return count > 0
    ? `VAT za ${month}: ${(vat / 100).toFixed(2)} zł z ${count} paragonów kasy.`
    : `Brak paragonów kasy w ${month}. VAT za ten miesiąc wynosi 0 zł.`;
}

export function payTax(
  state: BankState,
  input: { taxId: string },
  now: Date = new Date(),
): string {
  const bill = state.taxes.find((t) => t.id === input.taxId);
  if (!bill) throw new Error("Nie znaleziono podatku.");
  if (bill.status === "paid") throw new Error("Ten podatek jest już zapłacony.");
  const acc = storeAccount(state);
  if (bill.amount > acc.balance) throw new Error("Brak środków na koncie firmowym sklepu.");
  acc.balance -= bill.amount;
  bill.status = "paid";
  bill.paidAt = now.toISOString();
  addTx(state, {
    accountId: acc.id,
    type: "tax",
    amount: -bill.amount,
    title: `${bill.kind} za ${bill.period}`,
    counterparty: "Urząd Skarbowy",
    createdAt: now.toISOString(),
  });
  return `${bill.kind} za ${bill.period} zapłacony z konta firmowego.`;
}

/* ------------------------------ integracja z kasą (API) ------------------------------ */

/**
 * Płatność kartą bankową w sklepie (terminal kasy).
 * Karta jest sprawdzana po numerze albo kodzie kreskowym. PIN karty jest wymagany, gdy kwota ≥ 50 zł.
 * Pieniądze idą z konta klienta na konto firmowe sklepu, tytuł: „Zakup w sklepie”.
 */
export function payByCard(
  state: BankState,
  input: { cardNumber?: string; barcode?: string; pin?: string; amount: number; title?: string },
  now: Date = new Date(),
): { message: string; clientName: string; amount: number } {
  const num = String(input.cardNumber ?? "").replace(/\D/g, "");
  const bar = String(input.barcode ?? "").replace(/\D/g, "");
  if (!num && !bar) throw new Error("Podaj numer karty albo zeskanuj kod kreskowy karty.");
  const card = state.cards.find((c) => (num && c.number === num) || (bar && c.barcode === bar));
  if (!card) throw new Error("Nie znaleziono karty w banku.");
  if (!card.active) throw new Error("Karta jest zablokowana.");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Nieprawidłowa kwota płatności.");
  if (amount > card.limitSingle) throw new Error(`Kwota przekracza limit pojedynczej płatności karty (${(card.limitSingle / 100).toFixed(2)} zł).`);
  const today = dayKey(now);
  const spent = card.spentDay === today ? card.spentToday : 0;
  if (spent + amount > card.limitDaily) throw new Error(`Kwota przekracza dzienny limit karty (${(card.limitDaily / 100).toFixed(2)} zł, wykorzystano ${(spent / 100).toFixed(2)} zł).`);
  if (amount >= 5000) {
    if (!/^\d{4}$/.test(String(input.pin ?? ""))) throw new Error("Podaj 4-cyfrowy PIN karty (wymagany przy kwocie od 50 zł).");
    if (card.pin !== String(input.pin)) throw new Error("Błędny PIN karty.");
  }
  const acc = state.accounts.find((a) => a.id === card.accountId);
  if (!acc) throw new Error("Nie znaleziono konta karty.");
  if (amount > acc.balance) throw new Error("Brak środków na koncie klienta.");
  const client = state.clients.find((c) => c.id === card.clientId);
  const merchant = storeAccount(state);
  const at = now.toISOString();
  const title = (input.title || "Zakup w sklepie").slice(0, 80);
  acc.balance -= amount;
  merchant.balance += amount;
  card.spentDay = today;
  card.spentToday = spent + amount;
  addTx(state, { accountId: acc.id, type: "code_pay", amount: -amount, title, counterparty: merchant.name, createdAt: at });
  addTx(state, { accountId: merchant.id, type: "code_receive", amount, title, counterparty: `${client?.name ?? acc.name} · ${acc.number}`, createdAt: at });
  return { message: `Zapłacono kartą ${(amount / 100).toFixed(2)} zł.`, clientName: client?.name ?? acc.name, amount };
}

/** Dodaje brakujące elementy integracji (konto urzędu skarbowego, konta pracowników sklepu). */
export function ensureBankExtras(state: BankState, now: Date = new Date()): void {
  if (!Array.isArray(state.kasaLinks)) state.kasaLinks = [];
  if (!Array.isArray(state.payoutOrders)) state.payoutOrders = [];
  if (!state.accounts.some((a) => a.ownerType === "tax")) {
    state.accounts.push({
      id: "acc_tax",
      ownerId: "tax",
      ownerType: "tax",
      kind: "business",
      name: "Urząd Skarbowy – rachunek podatków",
      number: "12102000010000000000001010",
      balance: 0,
      createdAt: now.toISOString(),
    });
  }
  // Pracownicy sklepu, którzy mają konto w banku. Ola Wyrwij i Piotr Zieliński celowo nie mają konta (test braku konta).
  const kasaStaff: { staffId: string; staffName: string; clientId: string; clientPin: string; accId: string; number: string; balance: number }[] = [
    { staffId: "staff_seller", staffName: "Kasia Wiśniewska", clientId: "cli_kasia", clientPin: "4567", accId: "acc_kasia", number: "12102000010000000000001111", balance: 150000 },
    { staffId: "staff_manager", staffName: "Marek Nowak", clientId: "cli_marek", clientPin: "5678", accId: "acc_marek", number: "12102000010000000000001212", balance: 240000 },
  ];
  for (const k of kasaStaff) {
    if (!state.clients.some((c) => c.id === k.clientId)) {
      state.clients.push({ id: k.clientId, name: k.staffName, email: `${k.clientId.replace("cli_", "")}@sklep.pl`, password: "sklep123", pin: k.clientPin, phone: "—" });
    }
    if (!state.accounts.some((a) => a.id === k.accId)) {
      state.accounts.push({ id: k.accId, ownerId: k.clientId, ownerType: "client", kind: "personal", name: `${k.staffName} – konto osobiste (pracownik sklepu)`, number: k.number, balance: k.balance, createdAt: now.toISOString() });
    }
    if (!state.kasaLinks.some((l) => l.staffId === k.staffId)) {
      state.kasaLinks.push({ staffId: k.staffId, staffName: k.staffName, accountId: k.accId });
    }
  }
}

/** Realizuje zlecenie wypłat pracowników sklepu z kasy (przelew z konta firmowego sklepu). */
export function payKasaPayouts(
  state: BankState,
  input: { period: string; items: { staffId: string; name: string; amount: number }[] },
  now: Date = new Date(),
): PayoutOrder {
  ensureBankExtras(state, now);
  const store = storeAccount(state);
  const items: PayoutItem[] = [];
  for (const it of input.items) {
    const name = String(it.name ?? "").slice(0, 80);
    const amount = Math.round(Number(it.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      items.push({ staffId: it.staffId, name, amount: 0, status: "error", message: "Nieprawidłowa kwota wypłaty." });
      continue;
    }
    const link = state.kasaLinks.find((l) => l.staffId === it.staffId);
    const acc = link ? state.accounts.find((a) => a.id === link.accountId) : undefined;
    if (!link || !acc) {
      items.push({ staffId: it.staffId, name, amount, status: "no_account", message: `${name} nie ma konta osobistego w BankSawrk.` });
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
    addTx(state, { accountId: acc.id, type: "salary", amount, title: `Wypłata z KasaSklep${input.period ? ` (${input.period})` : ""}`, counterparty: "KasaSklep – konto firmowe sklepu", createdAt: at });
    items.push({ staffId: it.staffId, name, amount, status: "paid", message: `Wypłacono ${(amount / 100).toFixed(2)} zł na konto ${acc.number}.` });
  }
  const paid = items.filter((i) => i.status === "paid").length;
  const status: PayoutOrder["status"] = paid === items.length && items.length > 0 ? "paid" : paid > 0 ? "partial" : "failed";
  const order: PayoutOrder = { id: nid(state, "zle"), source: "kasa", createdAt: now.toISOString(), period: input.period, status, items };
  state.payoutOrders.unshift(order);
  return order;
}

/** Płatność podatku sklepu (VAT/PIT/ZUS) z kasy: przelew z konta firmowego sklepu na konto Urzędu Skarbowego. */
export function payKasaTax(
  state: BankState,
  input: { kind: TaxKind; period: string; amount: number; note?: string },
  now: Date = new Date(),
): TaxBill {
  ensureBankExtras(state, now);
  const kind: TaxKind = input.kind === "PIT" ? "PIT" : input.kind === "ZUS" ? "ZUS" : "VAT";
  const period = String(input.period ?? "").slice(0, 20);
  if (!/^\d{4}-\d{2}$/.test(period)) throw new Error("Podaj okres podatku w formacie RRRR-MM.");
  let bill = state.taxes.find((t) => t.kind === kind && t.period === period);
  if (bill?.status === "paid") throw new Error(`${kind} za ${period} jest już zapłacony.`);
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Kwota podatku musi być większa od zera.");
  const store = storeAccount(state);
  if (amount > store.balance) throw new Error("Brak środków na koncie firmowym sklepu.");
  const taxAcc = state.accounts.find((a) => a.ownerType === "tax");
  if (!taxAcc) throw new Error("Brak konta Urzędu Skarbowego.");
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
  addTx(state, { accountId: taxAcc.id, type: "tax", amount, title: `${kind} za ${period} – KasaSklep`, counterparty: "KasaSklep – konto firmowe sklepu", createdAt: at });
  return bill;
}

/* ------------------------------ automatyczne porządki ------------------------------ */

/** Wygaszenie przeterminowanych kodów, pobranie rat, oznaczenie zaległości. */
export function runAutomation(state: BankState, now: Date = new Date()): string[] {
  ensureBankExtras(state, now);
  const notes: string[] = [];
  for (const c of state.codes) {
    if (c.status === "active" && Date.parse(c.expiresAt) <= now.getTime()) {
      c.status = "expired";
    }
  }
  const today = dayKey(now);
  for (const card of state.cards) {
    if (card.spentDay !== today) {
      card.spentDay = today;
      card.spentToday = 0;
    }
  }
  notes.push(...chargeDueInstallments(state, now));
  return notes;
}
