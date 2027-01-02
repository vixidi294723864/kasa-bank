import "server-only";
import type { BankState } from "./bank";

const SUPABASE_URL = process.env.BANK_SUPABASE_URL;
const SUPABASE_KEY = process.env.BANK_SUPABASE_SERVICE_KEY;
const DOC_ID = "demo";

function headers(extra?: Record<string, string>): Record<string, string> {
  if (process.env.VERCEL_ENV === "preview" && SUPABASE_URL?.includes("abusaimjedrkcxfcocuq")) {
    throw new Error("Podgląd wymaga osobnej bazy.");
  }
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Brak konfiguracji połączenia banku z bazą.");
  return {
    apikey: SUPABASE_KEY,
    ...(SUPABASE_KEY.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${SUPABASE_KEY}` }),
    "Content-Type": "application/json",
    ...extra,
  };
}

async function fail(res: Response, what: string): Promise<never> {
  throw new Error(`${what} (HTTP ${res.status}).`);
}

export class BankWriteConflict extends Error {
  constructor() {
    super("Stan banku zmienił się. Sprawdź saldo i historię przed ponowieniem operacji.");
  }
}

interface Snapshot {
  data: BankState;
  updated_at: string;
}

export async function loadBankState(): Promise<Snapshot | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/bank_records?id=eq.${DOC_ID}&select=data,updated_at`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) await fail(res, "Nie udało się wczytać danych banku");
  const rows = (await res.json()) as Snapshot[];
  if (Array.isArray(rows) && rows.length === 0) return null;
  const row = rows?.[0];
  if (!Array.isArray(row?.data?.accounts) || !Number.isFinite(Date.parse(row.updated_at))) {
    throw new Error("Zapis banku ma nieobsługiwany format.");
  }
  return row;
}

/** Zmieniaj dokument wyłącznie, gdy od odczytu nie było innego zapisu. */
export async function saveBankState(state: BankState, revision: string | null): Promise<void> {
  const previous = revision === null ? 0 : Date.parse(revision);
  const updated_at = new Date(Math.max(Date.now(), previous + 1)).toISOString();
  const table = `${SUPABASE_URL}/rest/v1/bank_records`;
  const url =
    revision === null
      ? `${table}?on_conflict=id&select=id`
      : `${table}?id=eq.${DOC_ID}&updated_at=eq.${encodeURIComponent(revision)}&select=id`;
  const res = await fetch(url, {
    method: revision === null ? "POST" : "PATCH",
    headers: headers({
      Prefer: revision === null ? "resolution=ignore-duplicates,return=representation" : "return=representation",
    }),
    body: JSON.stringify({ ...(revision === null ? { id: DOC_ID } : {}), data: state, updated_at }),
  });
  if (!res.ok) await fail(res, "Nie udało się zapisać danych banku");
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== DOC_ID) throw new BankWriteConflict();
}

export interface KasaStaffRow {
  id: string;
  name: string;
  role: string;
  storeId: string;
}

export interface KasaStoreRow {
  id: string;
  name: string;
}

/** Pracownicy sklepu z kasy (tabela staff) – bank zakłada im konta automatycznie. */
export async function loadKasaStaff(): Promise<{ staff: KasaStaffRow[]; stores: KasaStoreRow[] }> {
  const h = headers();
  const [staffRes, storesRes] = await Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/staff?select=id,name,role,store_id`, { headers: h, cache: "no-store" }),
    fetch(`${SUPABASE_URL}/rest/v1/stores?select=id,name`, { headers: h, cache: "no-store" }),
  ]);
  if (!staffRes.ok) await fail(staffRes, "Nie udało się odczytać pracowników kasy");
  if (!storesRes.ok) await fail(storesRes, "Nie udało się odczytać sklepów");
  const staff = (await staffRes.json()) as { id: string; name: string; role: string; store_id: string }[];
  const stores = (await storesRes.json()) as { id: string; name: string }[];
  return {
    staff: staff.map((s) => ({ id: s.id, name: s.name, role: s.role, storeId: s.store_id })),
    stores: stores.map((s) => ({ id: s.id, name: s.name })),
  };
}

export interface KasaReceipt {
  id: string;
  total: number;
  createdAt: string;
}

/** Odczyty z kasy (tabela receipts) – do wyliczenia VAT w zakładce Podatki. */
export async function loadKasaReceipts(): Promise<KasaReceipt[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/receipts?select=id,total,created_at&order=created_at.desc&limit=2000`,
    { headers: headers(), cache: "no-store" },
  );
  if (!res.ok) await fail(res, "Nie udało się odczytać paragonów kasy");
  const rows = (await res.json()) as { id: string; total: number; created_at: string }[];
  return rows.map((r) => ({ id: r.id, total: Number(r.total) || 0, createdAt: r.created_at }));
}

export interface KasaCashData {
  receipts: { id: string; storeId: string; total: number; payment: string; createdAt: string }[];
  refunds: { id: string; storeId: string; amount: number; method: string; createdAt: string }[];
}

/** Odczyty gotówki kasy do rozliczenia dnia (UP-21). Tylko serwer, klucz service_role. */
export async function loadKasaCash(): Promise<KasaCashData> {
  const h = headers();
  const [receiptsRes, refundsRes] = await Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/receipts?select=id,store_id,total,payment,created_at&order=created_at.desc&limit=5000`, { headers: h, cache: "no-store" }),
    fetch(`${SUPABASE_URL}/rest/v1/refunds?select=id,store_id,amount,method,created_at&order=created_at.desc&limit=5000`, { headers: h, cache: "no-store" }),
  ]);
  if (!receiptsRes.ok) await fail(receiptsRes, "Nie udało się odczytać paragonów kasy");
  if (!refundsRes.ok) await fail(refundsRes, "Nie udało się odczytać zwrotów kasy");
  const receipts = (await receiptsRes.json()) as { id: string; store_id: string; total: number; payment: string; created_at: string }[];
  const refunds = (await refundsRes.json()) as { id: string; store_id: string; amount: number; method: string; created_at: string }[];
  return {
    receipts: receipts.map((r) => ({ id: r.id, storeId: r.store_id, total: Number(r.total) || 0, payment: r.payment, createdAt: r.created_at })),
    refunds: refunds.map((r) => ({ id: r.id, storeId: r.store_id, amount: Number(r.amount) || 0, method: r.method, createdAt: r.created_at })),
  };
}

// Wspólny licznik dla wszystkich instancji serwera, również po zimnym starcie.
export async function loginAllowed(operation: "login" | "payment" = "login"): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/bank_${operation}_allowed`, {
    method: "POST",
    headers: headers(),
    body: "{}",
    cache: "no-store",
  });
  if (!res.ok) throw Error("Brak ochrony logowania.");
  return (await res.json()) === true;
}
