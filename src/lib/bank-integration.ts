// Integracja kasy z bankiem BankSawrk przez przekaźnik /api/bank/* (klucz zostaje na serwerze).
// Bank działa jako osobna aplikacja (folder bank/, https://banksawrk.vercel.app).

export const BANK_APP_URL = "https://banksawrk.vercel.app";

/** Konto firmowe sklepu w banku. */
export const BANK_STORE_ACCOUNT_NUMBER = "12102000010000000000000505";

export const BANK_INTEGRATION_READY = true;

/** Kwota od której bank wymaga PIN-u karty przy płatności kartą (grosze). */
export const BANK_PIN_THRESHOLD = 5000;

export interface BankPayoutItemResult {
  staffId: string;
  name: string;
  amount: number;
  status: "paid" | "no_account" | "error";
  message: string;
}

export interface BankPayoutOrder {
  id: string;
  source: string;
  createdAt: string;
  period: string;
  status: "paid" | "partial" | "failed";
  items: BankPayoutItemResult[];
}

export interface BankTaxBill {
  id: string;
  kind: "VAT" | "PIT" | "ZUS";
  period: string;
  amount: number;
  note: string;
  status: "due" | "paid";
  paidAt: string | null;
}

function authorizeOperator(): Promise<string> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "m-auto rounded-2xl p-5 shadow-xl backdrop:bg-black/30";
    dialog.innerHTML =
      '<form method="dialog" class="grid gap-3"><label>Kod operatora BankSawrk<input type="password" autocomplete="off" required class="block rounded-lg border p-2"></label><button class="rounded-lg bg-emerald-700 p-2 text-white" value="ok">Potwierdź</button><button formnovalidate value="cancel">Anuluj</button></form>';
    document.body.append(dialog);
    dialog.onclose = () => {
      const token = dialog.querySelector("input")!.value;
      dialog.remove();
      resolve(dialog.returnValue === "ok" ? token : "");
    };
    dialog.showModal();
  });
}

export class BankRejected extends Error {}
export class OperatorLoginFailed extends Error {}
const pendingOperations = new Map<string, { body: string; id: ReturnType<typeof crypto.randomUUID> }>();
let authentication: Promise<void> | undefined;
const requestHeaders = { "Content-Type": "application/json", "x-bank-request": "1" };
export async function endOperatorSession() {
  if (process.env.NEXT_PUBLIC_KASA_BANK_AUTH_MODE === "pin") {
    const result = await fetch("/api/kasa-auth", {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify({ action: "logout" }),
    });
    if (!result.ok) throw Error("Nie udało się zamknąć sesji kasy.");
    return;
  }
  const result = await fetch("/api/bank/logout", { method: "POST", headers: requestHeaders });
  if (!result.ok) throw Error("Nie udało się zamknąć sesji bankowej.");
}
function signInOperator() {
  authentication ??= (async () => {
    const code = await authorizeOperator();
    if (!code) throw Error("Anulowano dostęp do banku.");
    const result = await fetch("/api/bank/session", {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify({ code }),
    });
    if (!result.ok) throw Error("Nie udało się zalogować operatora bankowego.");
  })().finally(() => {
    authentication = undefined;
  });
  return authentication;
}

async function callBank<T>(
  action: string,
  body?: unknown,
  suppliedId?: ReturnType<typeof crypto.randomUUID>,
): Promise<T & { ok: boolean; error?: string; message?: string }> {
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const pending = serialized && !suppliedId ? pendingOperations.get(action) : undefined;
  if (pending && pending.body !== serialized) throw Error("Najpierw rozlicz poprzednią próbę z tymi samymi danymi.");
  const id = suppliedId ?? pending?.id ?? crypto.randomUUID();
  if (serialized && !suppliedId) pendingOperations.set(action, { body: serialized, id });
  const send = () =>
    fetch(`/api/bank/${action}`, {
      method: serialized === undefined ? "GET" : "POST",
      headers: { ...requestHeaders, "idempotency-key": id },
      cache: "no-store",
      body: serialized,
    });
  let res = await send().catch(() => send());
  if (res.status === 401 && process.env.NEXT_PUBLIC_KASA_BANK_AUTH_MODE === "pin") {
    throw new OperatorLoginFailed("Sesja kasy wygasła. Zaloguj się PIN-em.");
  }
  if (res.status === 401) {
    try {
      await signInOperator();
    } catch (error) {
      if (serialized && !suppliedId && !pending) pendingOperations.delete(action);
      throw new OperatorLoginFailed(error instanceof Error ? error.message : "Nie udało się zalogować.");
    }
    res = await send().catch(() => send());
  }
  if (res.status === 409 || res.status >= 500) res = await send();
  let data: { ok?: boolean; error?: string; message?: string };
  try {
    data = (await res.json()) as { ok?: boolean; error?: string; message?: string };
  } catch {
    throw new Error(`Bank odpowiedział niepoprawnie (kod ${res.status}).`);
  }
  if (!data?.ok) {
    const message = data?.error || `Bank odrzucił operację (kod ${res.status}).`;
    if (res.status === 400) {
      if (serialized && !suppliedId) pendingOperations.delete(action);
      throw new BankRejected(message);
    }
    throw new Error(message);
  }
  if (serialized && !suppliedId) pendingOperations.delete(action);
  return data as T & { ok: boolean; error?: string; message?: string };
}

export async function bankPing(): Promise<{ service: string; time: string }> {
  return callBank<{ service: string; time: string }>("ping");
}

/** Płatność w kasie przez bank: kartą (numer/kod kreskowy) albo kodem 6-cyfrowym. */
export async function bankPay(
  input: {
    method: "card" | "code";
    amount: number;
    cardNumber?: string;
    barcode?: string;
    code?: string;
    pin?: string;
    title?: string;
  },
  operationId?: ReturnType<typeof crypto.randomUUID>,
): Promise<{ message: string; clientName?: string; amount: number }> {
  return callBank("pay", { ...input, title: input.title || "Zakup w sklepie" }, operationId);
}

export async function bankOrderPayouts(input: {
  period: string;
  items: { staffId: string; name: string; amount: number }[];
}): Promise<{ order: BankPayoutOrder; message: string }> {
  return callBank("payouts", input);
}

export async function bankListPayoutOrders(): Promise<BankPayoutOrder[]> {
  const r = await callBank<{ orders: BankPayoutOrder[] }>("payouts");
  return r.orders ?? [];
}

export async function bankPayTax(input: {
  kind: "VAT" | "PIT" | "ZUS";
  period: string;
  amount: number;
  note?: string;
}): Promise<{ bill: BankTaxBill; message: string }> {
  return callBank("taxes", input);
}

export async function bankListTaxes(): Promise<{ bills: BankTaxBill[]; storeBalance: number }> {
  const r = await callBank<{ bills: BankTaxBill[]; storeBalance: number }>("taxes");
  return { bills: r.bills ?? [], storeBalance: r.storeBalance ?? 0 };
}

export async function bankCompanyBalance(): Promise<{ balance: number; currency: string; asOf: string }> {
  const r = await callBank<{ balance: number; currency: string; asOf: string }>("company-balance");
  return { balance: r.balance, currency: r.currency ?? "PLN", asOf: r.asOf };
}

export interface BankCashSettlement {
  id: string;
  day: string;
  cashIn: number;
  refunds: number;
  amount: number;
  gross?: number;
  vat?: number;
  tax?: number;
  net?: number;
  manual?: boolean;
  status: "settled" | "discrepancy";
  note: string;
  createdAt: string;
}

export async function bankCashSettlementInfo(): Promise<{ cashOnHand: number; settlements: BankCashSettlement[] }> {
  const r = await callBank<{ cashOnHand?: number; settlements?: BankCashSettlement[] }>("cash-settlement");
  return { cashOnHand: r.cashOnHand ?? 0, settlements: r.settlements ?? [] };
}

export async function bankSettleCash(manual = false): Promise<{ ok: boolean; created?: number; settled?: BankCashSettlement[]; message?: string }> {
  const r = await callBank<{ created?: number; settled?: BankCashSettlement[]; message?: string }>("cash-settlement", manual ? { manual: true } : {});
  return { ok: true, created: r.created, settled: r.settled ?? [], message: r.message };
}

export async function bankLoyaltyStatus(input: { loyaltyCardNumber: string }): Promise<{ linked: boolean; accountId?: string; clientId?: string }> {
  const r = await callBank<{ linked: boolean; accountId?: string; clientId?: string }>("loyalty-status", input);
  return { linked: Boolean(r.linked), accountId: r.accountId, clientId: r.clientId };
}

export async function bankVerifyLoyaltyCard(input: { cardNumber?: string; barcode?: string; pin?: string }): Promise<{ accountId: string; clientId: string; cardId: string; clientName: string }> {
  const r = await callBank<{ accountId: string; clientId: string; cardId: string; clientName: string }>("loyalty-verify", input);
  return { accountId: r.accountId, clientId: r.clientId, cardId: r.cardId, clientName: r.clientName };
}

export async function bankLinkLoyalty(input: { storeId?: string; loyaltyCardNumber: string; cardNumber?: string; barcode?: string; pin?: string; managerId?: string }): Promise<{ message: string }> {
  const r = await callBank<{ message: string }>("loyalty-link", input);
  return { message: r.message ?? "Powiązano kartę lojalnościową." };
}

export async function bankUnlinkLoyalty(input: { storeId?: string; loyaltyCardNumber: string; managerId?: string }): Promise<{ message: string }> {
  const r = await callBank<{ message: string }>("loyalty-unlink", input);
  return { message: r.message ?? "Zdjęto powiązanie." };
}

export async function bankChargeLoyalty(input: { loyaltyCardNumber: string; amount: number; title?: string; receiptId?: string }): Promise<{ message: string; clientName: string; amount: number }> {
  const r = await callBank<{ message: string; clientName: string; amount: number }>("loyalty-charge", input);
  return { message: r.message, clientName: r.clientName, amount: r.amount };
}

export async function bankRefundLoyalty(input: { loyaltyCardNumber: string; amount: number; title?: string; receiptId?: string }): Promise<{ message: string; amount: number }> {
  const r = await callBank<{ message: string; amount: number }>("loyalty-refund", input);
  return { message: r.message, amount: r.amount };
}
