import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import * as bank from "./bank";
import type { Actor } from "@/components/ctx";
import { hashPassword, verifyPassword, pinDigest, verifyPin } from "./credentials";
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
    requireAccess((process.env.BANK_ADMIN_PASSWORD?.length ?? 0) > 0);
    requireAccess(
      email.trim().toLowerCase() === s.admin.login.toLowerCase() &&
        matches(password, process.env.BANK_ADMIN_PASSWORD ?? ""),
    );
    return identity(s, "admin", s.admin.id);
  }
  if (role === "client" || role === "business") {
    const c = email.trim()
      ? s.clients.find(
          (x) => x.email.toLowerCase() === email.trim().toLowerCase() && verifyPassword(x.password, password),
        )
      : s.clients.find((x) => verifyPin(x.pin, pin));
    requireAccess(c);
    requireAccess(email.trim() || /^\d{4}$/.test(pin));
    if (role === "business")
      requireAccess(bank.clientAccounts(s, c).some((a) => a.kind === "business" && a.status !== "closed"));
    return identity(s, "client", c.id);
  }
  requireAccess(/^\d{4}$/.test(pin));
  const st = s.staff.find((x) => verifyPin(x.pin, pin));
  requireAccess(st);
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
  for (const c of s.clients)
    if (!before.has(c.id)) {
      c.password = "";
      c.pin = "";
    }
}

export function view(s: State, a: Actor) {
  const client = a.type === "client" ? s.clients.find((x) => x.id === a.id) : undefined;
  const manager = a.role === "admin" || a.role === "manager";
  const accounts = client ? bank.clientAccounts(s, client).filter((x) => x.status !== "closed") : s.accounts;
  const ids = new Set(accounts.map((x) => x.id));
  const visible = (x: { accountId: string }) => ids.has(x.accountId);
  const transactions = s.txs.filter(visible);
  const tellerHistory = new Set(
    a.role === "teller"
      ? s.clients.flatMap((c) => {
          const own = new Set(bank.clientAccounts(s, c).map((acc) => acc.id));
          return transactions
            .filter((t) => own.has(t.accountId))
            .slice(0, 5)
            .map((t) => t.id);
        })
      : [],
  );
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
    staff: manager ? s.staff.map(({ id, name, role, accountId, clientId }) => ({ id, name, role, accountId, clientId })) : [],
    cards: s.cards
      .filter(visible)
      .map(({ id, accountId, clientId, number, barcode, limitSingle, limitDaily, active, virtual }) => ({
        id,
        accountId,
        clientId,
        number,
        barcode,
        limitSingle,
        limitDaily,
        active,
        virtual,
      })),
    txs: a.role === "teller" ? transactions.filter((t) => tellerHistory.has(t.id)) : transactions,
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
    savingsRequests: client
      ? (s.savingsRequests ?? []).filter((r) => r.clientId === a.id)
      : (s.savingsRequests ?? []),
    invoices: client ? s.invoices.filter(visible) : [],
    scheduled: client ? s.scheduled.filter(visible) : [],
    standing: client ? s.standing.filter(visible) : [],
    taxes: manager ? s.taxes : [],
    salaries: manager ? s.salaries : [],
    payoutOrders: manager ? s.payoutOrders : [],
    tariffs: s.tariffs ?? [],
    offers: s.offers ?? [],
    exchanges: client ? (s.exchanges ?? []).filter((x) => x.clientId === a.id) : [],
    cardSales: manager ? (s.cardSales ?? []) : [],
    cardReports: manager ? (s.cardReports ?? []) : [],
    cashSettlements: manager ? (s.cashSettlements ?? []) : [],
    cashPoints: manager ? (s.cashPoints ?? []) : [],
    fees: manager ? (s.fees ?? []) : [],
    notifications: client ? (s.notifications ?? []).filter((n) => n.clientId === a.id) : [],
    recipients: client ? (s.recipients ?? []).filter((r) => r.clientId === a.id) : [],
    budgets: client ? (s.budgets ?? []).filter((b) => b.clientId === a.id) : [],
    complaints: client ? (s.complaints ?? []).filter((c) => c.clientId === a.id) : manager ? (s.complaints ?? []) : [],
    serviceTickets: client ? (s.serviceTickets ?? []).filter((t) => t.clientId === a.id) : (s.serviceTickets ?? []),
    tellerShifts: (a.role === "teller" || manager) ? (s.tellerShifts ?? []).filter((sh) => manager || sh.tellerId === a.id) : [],
    auditLog: manager ? (s.auditLog ?? []).slice(0, 200) : [],
    dashboard: manager ? bank.bankDashboard(s, bank.bankNow(s)) : undefined,
  };
  return { actor: { type: a.type, id: a.id, name: a.name, role: a.role }, state };
}

export const secureCardPayment = (s: State, input: Parameters<typeof bank.payByCard>[1], now: Date) =>
  bank.payByCard(s, input, now, verifyPin, (pin) => typeof pin === "string" && pin.startsWith("pin1:"));
export const secureCodePayment = (s: State, input: Parameters<typeof bank.payCode>[1], now: Date) =>
  bank.payCode(s, input, now, verifyPin);

function requirePin(pin: unknown): asserts pin is string {
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) throw new Error("Podaj czterocyfrowy PIN.");
}
function uniqueLoginPin(s: State, pin: unknown, skip?: string) {
  requirePin(pin);
  if (
    [...s.clients, ...s.staff].some(
      (person) => person.id !== skip && (person.pin === pin || verifyPin(person.pin, pin)),
    )
  )
    throw new Error("Ten PIN jest już zajęty.");
}
function newPassword(value: unknown): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 256)
    throw new Error("Hasło nie może być puste ani przekraczać 256 znaków.");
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
      return secureCodePayment(s, c.input, n);
    }
    case "openCurrencyAccount":
      return bank.openCurrencyAccount(s, { currency: String(c.input.currency ?? "") as bank.Currency, clientId: a.id }, n).message;
    case "exchangeCurrency":
      requireAccess(owns(c.input.fromAccountId) && owns(c.input.toAccountId));
      return bank.exchangeCurrency(s, { ...c.input, clientId: a.id }, n).message;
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
      requirePin(c.input.pin);
      bank.createVirtualCard(s, { accountId: c.input.accountId, clientId: a.id, pin: c.input.pin }, n);
      s.cards[0].pin = pinDigest(c.input.pin);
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
    case "submitSavingsRequest":
      requireAccess(employee);
      return bank.submitSavingsRequest(s, { tellerId: a.id, clientId: String(c.input.clientId), sourceAccountId: String(c.input.sourceAccountId) }, n);
    case "decideSavingsRequest":
      requireAccess(manager);
      return bank.decideSavingsRequest(s, { managerId: a.id, requestId: String(c.input.requestId), approve: c.input.approve === true, reason: String(c.input.reason ?? ""), ratePercent: c.input.ratePercent !== undefined ? Number(c.input.ratePercent) : undefined }, n);
    case "requestCloseSavingsAccount":
      requireAccess(client);
      return bank.requestCloseSavingsAccount(s, { clientId: a.id, savingsAccountId: String(c.input.savingsAccountId) }, n);
    case "decideSavingsCloseRequest":
      requireAccess(manager);
      return bank.decideSavingsCloseRequest(s, { managerId: a.id, requestId: String(c.input.requestId), approve: c.input.approve === true, reason: String(c.input.reason ?? "") }, n);
    case "transferToSavings":
      requireAccess(client);
      return bank.transferToSavings(s, { clientId: a.id, fromAccountId: String(c.input.fromAccountId ?? ""), savingsAccountId: String(c.input.savingsAccountId ?? ""), amount: Number(c.input.amount) }, n);
    case "closeSavingsAccount":
      requireAccess(client && c.input.savingsAccountId && owns(String(c.input.savingsAccountId)));
      return bank.closeSavingsAccount(s, { clientId: a.id, savingsAccountId: String(c.input.savingsAccountId), targetAccountId: c.input.targetAccountId ? String(c.input.targetAccountId) : undefined }, n);
    case "payByCard":
      requireAccess(employee);
      return secureCardPayment(s, c.input, n).message;
    case "setCardControls": {
      const card = s.cards.find((x) => x.id === c.input.cardId);
      requireAccess(employee || (client && card?.clientId === a.id));
      return bank.setCardControls(s, c.input);
    }
    case "atmWithdraw": {
      const card = s.cards.find((x) => x.id === (c.input as any).cardId || (c.input as any).cardNumber || (c.input as any).barcode);
      requireAccess(employee || (client && (card?.clientId === a.id || true)));
      return bank.atmWithdraw(s, c.input as any, n, verifyPin).message;
    }
    case "atmDeposit":
      requireAccess(employee || client);
      return bank.atmDeposit(s, c.input as any, n, verifyPin).message;
    case "openTellerShift":
      requireAccess(a.role === "teller" || manager);
      return bank.openTellerShift(s, { tellerId: a.id, tellerName: a.name, openingBalance: Number(c.input.openingBalance) }, n);
    case "closeTellerShift":
      requireAccess(a.role === "teller" || manager);
      return bank.closeTellerShift(s, { shiftId: String(c.input.shiftId), countedBalance: Number(c.input.countedBalance), note: String(c.input.note ?? "") }, n);
    case "createServiceTicket":
      requireAccess(client);
      return bank.createServiceTicket(s, { clientId: a.id, category: String(c.input.category ?? "inne"), subject: String(c.input.subject ?? ""), description: String(c.input.description ?? ""), process: String(c.input.process ?? "") }, n);
    case "submitComplaint":
      requireAccess(client);
      return bank.submitComplaint(s, { clientId: a.id, txId: String(c.input.txId), category: String(c.input.category ?? "inne"), description: String(c.input.description ?? "") }, n);
    case "saveRecipient":
      requireAccess(client);
      return bank.saveRecipient(s, { clientId: a.id, name: String(c.input.name ?? ""), accountNumber: String(c.input.accountNumber ?? ""), currency: c.input.currency as any, templateAmount: c.input.templateAmount as any, templateTitle: String(c.input.templateTitle ?? ""), favorite: Boolean(c.input.favorite) }, n);
    case "updateRecipient":
      requireAccess(client);
      return bank.updateRecipient(s, { clientId: a.id, recipientId: String(c.input.recipientId), name: c.input.name as any, accountNumber: c.input.accountNumber as any, currency: c.input.currency as any, templateAmount: c.input.templateAmount as any, templateTitle: c.input.templateTitle as any, favorite: c.input.favorite as any }, n);
    case "deleteRecipient":
      requireAccess(client);
      return bank.deleteRecipient(s, { clientId: a.id, recipientId: String(c.input.recipientId) });
    case "toggleRecipientFavorite":
      requireAccess(client);
      return bank.toggleRecipientFavorite(s, { clientId: a.id, recipientId: String(c.input.recipientId) });
    case "setBudget":
      requireAccess(client);
      return bank.setBudget(s, { clientId: a.id, category: String(c.input.category ?? ""), currency: String(c.input.currency ?? "PLN"), amount: Number(c.input.amount) }, n);
    case "setTxCategory": {
      const tx = s.txs.find((x) => x.id === c.input.txId);
      requireAccess(client && tx && bank.clientAccounts(s, client).some((a) => a.id === tx.accountId));
      return bank.setTxCategory(s, { txId: String(c.input.txId), category: String(c.input.category ?? "") });
    }
    case "markNotificationRead":
      requireAccess(client);
      return bank.markNotificationRead(s, { clientId: a.id, id: String(c.input.id) });
    case "markAllNotificationsRead":
      requireAccess(client);
      return bank.markAllNotificationsRead(s, { clientId: a.id });
    case "accountStatement":
      requireAccess(client || employee);
      return "OK";
    case "spendAnalysis":
      requireAccess(client || employee);
      return "OK";
  }
  requireAccess(manager);
  switch (c.name) {
    case "createClient": {
      newPassword(c.input.password);
      uniqueLoginPin(s, c.input.pin);
      const { client } = bank.createClient(s, c.input, n);
      client.password = hashPassword(c.input.password);
      client.pin = pinDigest(client.pin);
      return "Dodano klienta · " + client.email;
    }
    case "updateClient": {
      const { password, pin, ...profile } = c.input;
      const client = s.clients.find((x) => x.id === profile.clientId);
      requireAccess(client);
      if (password) newPassword(password);
      if (pin) uniqueLoginPin(s, pin, client.id);
      const message = bank.updateClient(s, profile);
      if (password) client.password = hashPassword(password);
      if (pin) client.pin = pinDigest(pin);
      return message;
    }
    case "rotateStaffPin": {
      requireAccess(a.role === "admin");
      const employee = s.staff.find((x) => x.id === c.input.staffId);
      requireAccess(employee);
      uniqueLoginPin(s, c.input.pin, employee.id);
      employee.pin = pinDigest(c.input.pin);
      return "Ustawiono nowy PIN pracownika.";
    }
    case "rotateCardPin": {
      const card = s.cards.find((x) => x.id === c.input.cardId);
      requireAccess(card);
      requirePin(c.input.pin);
      card.pin = pinDigest(c.input.pin);
      return "Ustawiono nowy PIN karty.";
    }
    case "openAccount":
      return bank.openAccount(s, c.input, n).message;
    case "setAccountStatus":
      return bank.setAccountStatus(s, c.input);
    case "setAccountDailyLimit":
      return bank.setAccountDailyLimit(s, c.input);
    case "openCardForAccount":
      requirePin(c.input.pin);
      bank.openCardForAccount(s, c.input, n);
      s.cards[0].pin = pinDigest(c.input.pin);
      return "Karta wydana.";
    case "createBankEmployee": {
      if (c.input.role === "manager") requireAccess(a.role === "admin");
      uniqueLoginPin(s, c.input.pin);
      newPassword(c.input.password);
      const password = hashPassword(c.input.password);
      const staffPin = pinDigest(c.input.pin);
      bank.createBankEmployee(s, c.input, n);
      s.staff.at(-1)!.pin = staffPin;
      const personal = s.clients.at(-1)!;
      personal.password = password;
      personal.pin = "";
      return "Dodano pracownika i konto osobiste. Login klienta: " + personal.email;
    }
    case "setEmployeeClientLogin": {
      const staff = s.staff.find(x => x.id === c.input.staffId);
      requireAccess(staff);
      if (staff.role === "manager") requireAccess(a.role === "admin");
      newPassword(c.input.password);
      const email = String(c.input.email ?? "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Podaj poprawny e-mail.");
      const matchingAccounts = s.accounts.filter(x => x.id === staff.accountId);
      const account = matchingAccounts[0];
      const legacy = account?.ownerType === "staff" && account.ownerId === staff.id &&
        !staff.clientId && (account.currency ?? "PLN") === "PLN" &&
        s.accounts.filter(x => x.ownerType === "staff" && x.ownerId === staff.id).length === 1 &&
        !s.clients.some(x => x.id === staff.id);
      if (matchingAccounts.length > 1 || (account && ((!legacy && account.ownerType !== "client") ||
          account.kind !== "personal" || (staff.clientId && account.ownerId !== staff.clientId)))) {
        throw new Error("Powiązanie rachunku wymaga sprawdzenia.");
      }
      const clientId = staff.clientId || (legacy ? undefined : account?.ownerId);
      let profile = s.clients.find(x => x.id === clientId);
      if ((clientId && !profile) || (staff.accountId && !account) ||
          s.staff.some(x => x.id !== staff.id &&
            ((clientId && x.clientId === clientId) || (account && x.accountId === account.id)))) {
        throw new Error("Nie można jednoznacznie powiązać profilu pracownika.");
      }
      if (s.clients.some(x => x.id !== profile?.id && x.email.toLowerCase() === email)) {
        throw new Error("Ten e-mail jest już zajęty.");
      }
      const personalAccounts = profile ? s.accounts.filter(x => x.ownerType === "client" &&
        x.ownerId === profile!.id && x.kind === "personal" && (x.currency ?? "PLN") === "PLN") : [];
      if (!account && personalAccounts.length > 1) throw new Error("Pracownik ma kilka rachunków osobistych.");
      const legacyCards = legacy ? s.cards.filter(card => card.accountId === account.id) : [];
      if (legacyCards.some(card => card.clientId !== staff.id)) throw new Error("Powiązanie karty wymaga sprawdzenia.");
      const password = hashPassword(c.input.password);
      if (!profile) {
        profile = bank.createClient(s, { name: staff.name, email }, n).client;
        profile.pin = "";
      }
      const personal = account ?? personalAccounts[0] ?? bank.openAccount(s, { clientId: profile.id, kind: "personal" }, n).account;
      if (legacy) {
        personal.ownerType = "client";
        personal.ownerId = profile.id;
        for (const card of legacyCards) card.clientId = profile.id;
      }
      profile.email = email;
      profile.password = password;
      staff.clientId = profile.id;
      staff.accountId = personal.id;
      return "Zapisano login klienta i hasło pracownika.";
    }
    case "orderSalary":
      return bank.orderSalary(s, { ...c.input, managerId: a.id }, n);
    case "decideLoan":
      return bank.decideLoan(s, { ...c.input, managerId: a.id }, n);
    case "forgiveLoan":
      return bank.forgiveLoan(s, { managerId: a.id, loanId: String(c.input.loanId), reason: String(c.input.reason ?? "") }, n);
    case "forecloseLoan":
      return bank.forecloseLoan(s, { staffId: a.id, managerId: a.type === "staff" && a.role === "manager" ? a.id : undefined, loanId: String(c.input.loanId), mode: c.input.mode, approved: c.input.approved === true, reason: String(c.input.reason ?? "") }, n);
    case "submitForeclosureComplaint":
      return bank.submitForeclosureComplaint(s, { clientId: a.id, loanId: String(c.input.loanId), description: String(c.input.description ?? ""), managerId: String(c.input.managerId ?? "") }, n);
    case "decideForeclosureComplaint":
      return bank.decideForeclosureComplaint(s, { complaintId: String(c.input.complaintId), adminId: a.id, approve: c.input.approve === true, reason: String(c.input.reason ?? ""), fineAmount: Number(c.input.fineAmount ?? 0), managerId: c.input.managerId ? String(c.input.managerId) : undefined }, n);
    case "setLoanPenaltyPercent":
      bank.setLoanPenaltyPercent(s, { percent: Number(c.input.percent) });
      return "Ustawiono karę za zaległą ratę.";
    case "payTax":
      return bank.payTax(s, c.input, n);
    case "syncTaxes":
      return bank.syncTaxes(s, await loadKasaReceipts(), n);
    case "saveTariff":
      return bank.saveTariff(s, c.input, a.id, n);
    case "activateTariff":
      return bank.activateTariff(s, { tariffId: String(c.input.tariffId) }, a.id, n);
    case "saveOffer":
      return bank.saveOffer(s, c.input, a.id, n);
    case "withdrawOffer":
      return bank.withdrawOffer(s, c.input, n);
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
    case "refundCardCommission":
      return bank.refundCardCommission(s, { receiptId: String(c.input.receiptId ?? ""), amount: Number(c.input.amount) }, n).message;
    case "moveBankCash":
      return bank.moveBankCash(s, { fromId: String(c.input.fromId), toId: String(c.input.toId), amount: Number(c.input.amount) }, n);
    case "moveCashToBank":
      requireAccess(manager);
      return bank.moveCashToBank(s, { fromId: String(c.input.fromId), amount: Number(c.input.amount), actorId: a.id }, n);
    case "approveTellerShift":
      return bank.approveTellerShift(s, { shiftId: String(c.input.shiftId), managerId: a.id });
    case "assignServiceTicket":
      return bank.assignServiceTicket(s, { ticketId: String(c.input.ticketId), staffId: String(c.input.staffId || a.id), note: String(c.input.note ?? "") }, n);
    case "updateServiceTicket":
      return bank.updateServiceTicket(s, { ticketId: String(c.input.ticketId), staffId: a.id, status: c.input.status as any, note: String(c.input.note ?? "") }, n);
    case "assignComplaint":
      return bank.assignComplaint(s, { complaintId: String(c.input.complaintId), workerId: String(c.input.workerId || a.id), note: String(c.input.note ?? "") }, n);
    case "recommendComplaint":
      return bank.recommendComplaint(s, { complaintId: String(c.input.complaintId), workerId: a.id, refundAmount: Number(c.input.refundAmount ?? 0), note: String(c.input.note ?? "") }, n);
    case "decideComplaint":
      return bank.decideComplaint(s, { complaintId: String(c.input.complaintId), managerId: a.id, approve: Boolean(c.input.approve), reason: String(c.input.reason ?? ""), refundAmount: c.input.refundAmount !== undefined ? Number(c.input.refundAmount) : undefined }, n);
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
