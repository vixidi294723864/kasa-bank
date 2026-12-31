import "server-only";
import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import * as bank from "./bank";
import type { Actor } from "@/components/ctx";
import type { Command } from "./command";
import { loadKasaStaff, loadKasaReceipts } from "./db";

type State = bank.BankState;
export class Forbidden extends Error {}
function requireAccess(ok: unknown): asserts ok {
  if (!ok) throw new Forbidden("Brak dostępu do operacji.");
}

function mac(value: string) {
  const key = process.env.BANK_SESSION_SECRET;
  if (!key || key.length < 32) throw Error("Brak konfiguracji sesji.");
  return createHmac("sha256", key).update(value).digest("hex");
}
export function matches(a: string, b: string) {
  return !!a && !!b && timingSafeEqual(Buffer.from(mac(a)), Buffer.from(mac(b)));
}
function identity(s: State, type: string, id: string) {
  if (type === "admin" && id === s.admin.id) return { ...s.admin, type: "admin" as const, role: "admin" as const };
  const client = s.clients.find((x) => x.id === id);
  if (type === "client" && client) return { ...client, type: "client" as const, role: "client" as const };
  const staff = s.staff.find((x) => x.id === id);
  if (type === "staff" && staff) return { ...staff, type: "staff" as const };
  throw new Forbidden();
}
export function login(s: State, role: string, email: string, password: string, pin: string) {
  if (role === "admin") {
    requireAccess((process.env.BANK_ADMIN_PASSWORD?.length ?? 0) >= 16);
    requireAccess(
      email.trim().toLowerCase() === s.admin.login.toLowerCase() &&
        matches(password, process.env.BANK_ADMIN_PASSWORD ?? ""),
    );
    return identity(s, "admin", s.admin.id);
  }
  if (role === "client" || role === "business") {
    const c = email.trim() ? bank.loginClient(s, email, password) : bank.loginClientPin(s, pin);
    requireAccess(email.trim() || /^\d{4}$/.test(pin));
    if (role === "business")
      requireAccess(bank.clientAccounts(s, c).some((a) => a.kind === "business" && a.status !== "closed"));
    return identity(s, "client", c.id);
  }
  requireAccess(/^\d{4}$/.test(pin));
  const st = bank.loginStaff(s, pin);
  requireAccess(role === (st.role === "manager" ? "manager" : "staff"));
  return identity(s, "staff", st.id);
}
export function ticket(s: State, a: Actor, expires = Date.now() + 1800000) {
  const data = Buffer.from(JSON.stringify([a.type, a.id, expires])).toString("base64url");
  const person = identity(s, a.type, a.id);
  const credential =
    person.type === "admin"
      ? process.env.BANK_ADMIN_PASSWORD
      : person.type === "client"
        ? [person.password, person.pin]
        : person.pin;
  return data + "." + mac(JSON.stringify([data, person.role, credential]));
}
export function session(s: State, value: string) {
  const [type, id, expires] = JSON.parse(Buffer.from(value.split(".")[0], "base64url").toString());
  const a = identity(s, type, id);
  requireAccess(expires > Date.now() && matches(ticket(s, a, expires), value));
  return a;
}

export async function sync(s: State) {
  bank.ensureBankExtras(s);
  const { staff, stores } = await loadKasaStaff();
  // Publiczne role kasy nie mogą samodzielnie nadawać dostępu do rachunku sklepu.
  const storeId = process.env.BANK_STORE_ID;
  const owner = process.env.BANK_OWNER_STAFF_ID;
  if (!storeId || !owner) throw Error("Brak konfiguracji sklepu.");
  const approved = staff
    .filter((x) => x.storeId === storeId)
    .map((x) => ({ ...x, role: x.role === "owner" && x.id !== owner ? "seller" : x.role }));
  for (const c of s.clients)
    if (c.kasaRole === "owner" && !approved.some((x) => x.id === c.kasaStaffId && x.role === "owner"))
      delete c.kasaRole;
  const before = new Set(s.clients.map((x) => x.id));
  bank.syncKasaStaff(s, approved, stores, bank.bankNow(s));
  for (const c of s.clients) if (!before.has(c.id)) c.password = randomBytes(32).toString("hex");
}

export function view(s: State, a: Actor) {
  const client = a.type === "client" ? s.clients.find((x) => x.id === a.id) : undefined;
  const manager = a.role === "admin" || a.role === "manager";
  const accounts = client ? bank.clientAccounts(s, client).filter((x) => x.status !== "closed") : s.accounts;
  const ids = new Set(accounts.map((x) => x.id));
  const visible = (x: { accountId: string }) => ids.has(x.accountId);
  const transactions = s.txs.filter(visible);
  const tellerHistory = new Set(a.role === "teller"
    ? s.clients.flatMap(c => {
        const own = new Set(bank.clientAccounts(s,c).map(acc=>acc.id));
        return transactions.filter(t=>own.has(t.accountId)).slice(0,5).map(t=>t.id);
      })
    : []);
  const state = {
    version: s.version,
    clock: s.clock,
    accounts,
    clients: (client ? [client] : s.clients).map(({ id, name, email, phone, kasaStaffId, kasaRole, kasaStoreId }) => ({
      id,
      name,
      email,
      phone,
      kasaStaffId,
      kasaRole,
      kasaStoreId,
    })),
    staff: manager ? s.staff.map(({ id, name, role, accountId }) => ({ id, name, role, accountId })) : [],
    cards: s.cards.filter(visible).map(({ pin, ...card }) => card),
    txs: a.role === "teller" ? transactions.filter(t=>tellerHistory.has(t.id)) : transactions,
    codes: client ? s.codes.filter((x) => x.clientId === a.id && visible(x)) : [],
    deposits: s.deposits.filter((x) => manager || (client && x.clientId === a.id && visible(x))),
    loans: s.loans
      .filter((x) => !client || (x.clientId === a.id && visible(x)))
      .map((l) =>
        a.role === "teller"
          ? {
              id: l.id,
              clientId: l.clientId,
              kind: l.kind,
              amount: l.amount,
              months: l.months,
              status: l.status,
              purpose: l.purpose,
              createdAt: l.createdAt,
              rejectReason: l.rejectReason,
            }
          : l,
      ),
    invoices: client ? s.invoices.filter(visible) : [],
    scheduled: client ? s.scheduled.filter(visible) : [],
    standing: client ? s.standing.filter(visible) : [],
    taxes: manager ? s.taxes : [],
    salaries: manager ? s.salaries : [],
    payoutOrders: manager ? s.payoutOrders : [],
  };
  return { actor: { type: a.type, id: a.id, name: a.name, role: a.role }, state };
}

export async function execute(s: State, a: Actor, c: Command) {
  const n = bank.bankNow(s);
  const client = s.clients.find((x) => x.id === a.id && a.type === "client");
  const manager = a.role === "manager" || a.role === "admin";
  const employee = manager || a.role === "teller";
  const owns = (id?: string) =>
    !!client && bank.clientAccounts(s, client).some((x) => x.id === id && x.status !== "closed");
  const mine = (x?: { accountId: string; clientId: string }) => x && x.clientId === a.id && owns(x.accountId);
  if (!c || typeof c.name !== "string" || c.input == null) throw new Forbidden();
  if (typeof c.input === "object") {
    for (const [k, v] of Object.entries(c.input)) {
      if (
        v != null &&
        typeof v === "object" &&
        !(k === "installmentNos" && Array.isArray(v) && v.every(Number.isSafeInteger))
      )
        throw new Forbidden();
      if (typeof v === "string" && v.length > 512) throw new Forbidden();
      if (
        [
          "limitDaily",
          "limitSingle",
          "dailyLimit",
          "amount",
          "amountNet",
          "monthlyIncome",
          "otherObligations",
          "assetsValue",
        ].includes(k) &&
        v !== null &&
        (!Number.isSafeInteger(v) || Number(v) < 0)
      )
        throw new Forbidden();
    }
  }
  switch (c.name) {
    case "transfer":
      requireAccess(owns(c.input.fromAccountId));
      return bank.transfer(s, c.input, n);
    case "generateCode":
      requireAccess(owns(c.input.accountId));
      bank.generateCode(s, { ...c.input, clientId: a.id }, n);
      return "Kod gotowy. Ważny 10 minut.";
    case "payCode": {
      const code = s.codes.find((x) => x.code === c.input.code);
      if (!employee) requireAccess(mine(code) && !c.input.merchantNumber);
      if (c.input.merchantNumber)
        requireAccess(
          s.accounts.some((x) => x.number === c.input.merchantNumber && ["store", "bank"].includes(x.ownerType)),
        );
      return bank.payCode(s, c.input, n);
    }
    case "openDeposit":
      requireAccess(owns(c.input.accountId));
      return bank.openDeposit(s, { ...c.input, clientId: a.id }, n);
    case "closeDeposit":
      requireAccess(mine(s.deposits.find((x) => x.id === c.input.depositId)));
      return bank.closeDeposit(s, c.input, n);
    case "repayLoan":
      requireAccess(mine(s.loans.find((x) => x.id === c.input.loanId)));
      return bank.repayLoan(s, c.input, n);
    case "createVirtualCard":
      requireAccess(owns(c.input.accountId));
      bank.createVirtualCard(s, { accountId: c.input.accountId, clientId: a.id, pin: c.input.pin }, n);
      return "Karta wirtualna utworzona.";
    case "setCardActive":
      requireAccess(employee || mine(s.cards.find((x) => x.id === c.input.cardId)));
      return bank.setCardActive(s, { ...c.input, actorId: a.id });
    case "setCardLimits":
      requireAccess(employee || mine(s.cards.find((x) => x.id === c.input.cardId)));
      return bank.setCardLimits(s, c.input);
    case "createInvoice":
      requireAccess(owns(c.input.accountId));
      return bank.createInvoice(s, { ...c.input, clientId: a.id }, n);
    case "payInvoice":
      requireAccess(owns(s.invoices.find((x) => x.id === c.input.invoiceId)?.accountId));
      return bank.payInvoice(s, c.input, n);
    case "createScheduledTransfer":
      requireAccess(owns(c.input.accountId));
      return bank.createScheduledTransfer(s, { ...c.input, clientId: a.id }, n);
    case "createStandingOrder":
      requireAccess(owns(c.input.accountId));
      return bank.createStandingOrder(s, { ...c.input, clientId: a.id }, n);
    case "cancelScheduledTransfer":
      requireAccess(owns(s.scheduled.find((x) => x.id === c.input.scheduledId)?.accountId));
      return bank.cancelScheduledTransfer(s, c.input);
    case "cancelStandingOrder":
      requireAccess(owns(s.standing.find((x) => x.id === c.input.standingId)?.accountId));
      return bank.cancelStandingOrder(s, c.input);
    case "tellerCash":
      requireAccess(employee);
      return bank.tellerCash(s, { ...c.input, tellerId: a.id }, n);
    case "submitLoan":
      requireAccess(employee);
      return bank.submitLoan(s, { ...c.input, tellerId: a.id }, n);
    case "payByCard":
      requireAccess(employee);
      return bank.payByCard(s, c.input, n).message;
  }
  requireAccess(manager);
  switch (c.name) {
    case "createClient":
      requireAccess(typeof c.input.password === "string" && c.input.password.trim().length >= 4);
      return "Dodano klienta · " + bank.createClient(s, c.input, n).client.email;
    case "updateClient":
      return bank.updateClient(s, c.input);
    case "openAccount":
      return bank.openAccount(s, c.input, n).message;
    case "setAccountStatus":
      return bank.setAccountStatus(s, c.input);
    case "setAccountDailyLimit":
      return bank.setAccountDailyLimit(s, c.input);
    case "openCardForAccount":
      bank.openCardForAccount(s, c.input, n);
      return "Karta wydana.";
    case "createBankEmployee":
      bank.createBankEmployee(s, c.input, n);
      s.clients[s.clients.length - 1].password = randomBytes(32).toString("hex");
      return "Dodano pracownika i konto osobiste.";
    case "orderSalary":
      return bank.orderSalary(s, { ...c.input, managerId: a.id }, n);
    case "decideLoan":
      return bank.decideLoan(s, { ...c.input, managerId: a.id }, n);
    case "payTax":
      return bank.payTax(s, c.input, n);
    case "syncTaxes":
      return bank.syncTaxes(s, await loadKasaReceipts(), n);
    case "setClockSpeed":
      bank.setClockSpeed(s, c.input);
      return "Zmieniono tempo zegara.";
    case "advanceClock":
      requireAccess(Number.isSafeInteger(c.input) && c.input > 0 && c.input <= 3650 * 86400000);
      bank.advanceClock(s, c.input);
      bank.runAutomation(s);
      return "Przesunięto zegar.";
    case "runAutomation":
      bank.runAutomation(s);
      return "Sprawdzono raty i zlecenia.";
    default:
      throw new Forbidden();
  }
}

type Ledger = Record<string, { digest: string; result: unknown }>;
export async function once<T>(
  s: State & { operations?: Ledger },
  scope: string,
  id: string,
  payload: unknown,
  fn: () => T | Promise<T>,
) {
  requireAccess(/^[a-f0-9-]{36}$/i.test(id));
  const key = scope + ":" + id;
  const digest = mac(JSON.stringify(payload));
  const ledger: Ledger = (s.operations ??= {});
  const prior = ledger[key];
  if (prior) {
    requireAccess(matches(prior.digest, digest));
    return { result: prior.result as T, replay: true };
  }
  const result = await fn();
  ledger[key] = { digest, result };
  return { result, replay: false };
}
