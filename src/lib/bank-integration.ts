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

async function callBank<T>(action: string, body?: unknown): Promise<T & { ok: boolean; error?: string; message?: string }> {
  let res: Response;
  try {
    res = await fetch(`/api/bank/${action}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("Brak połączenia z bankiem. Sprawdź internet i spróbuj ponownie.");
  }
  let data: { ok?: boolean; error?: string; message?: string };
  try {
    data = (await res.json()) as { ok?: boolean; error?: string; message?: string };
  } catch {
    throw new Error(`Bank odpowiedział niepoprawnie (kod ${res.status}).`);
  }
  if (!data?.ok) throw new Error(data?.error || `Bank odrzucił operację (kod ${res.status}).`);
  return data as T & { ok: boolean; error?: string; message?: string };
}

export async function bankPing(): Promise<{ service: string; time: string }> {
  return callBank<{ service: string; time: string }>("ping");
}

/** Płatność w kasie przez bank: kartą (numer/kod kreskowy) albo kodem 6-cyfrowym. */
export async function bankPay(input: {
  method: "card" | "code";
  amount: number;
  cardNumber?: string;
  barcode?: string;
  code?: string;
  pin?: string;
  title?: string;
}): Promise<{ message: string; clientName?: string; amount: number }> {
  return callBank("pay", { ...input, title: input.title || "Zakup w sklepie" });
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
