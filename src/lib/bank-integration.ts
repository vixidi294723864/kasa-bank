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

async function callBank<T>(
  action: string,
  body?: unknown,
): Promise<T & { ok: boolean; error?: string; message?: string }> {
  const operator = await authorizeOperator();
  if (!operator) throw Error("Anulowano dostęp do banku.");
  const operationId = crypto.randomUUID();
  let res: Response;
  try {
    const send = () =>
      fetch(`/api/bank/${action}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "Content-Type": "application/json", "x-operator": operator, "idempotency-key": operationId },
        cache: "no-store",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    res = await send().catch(() => send());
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
