// Połączenie z Supabase (PostgREST) bez dodatkowej biblioteki.
// Klucz publikowalny jest kluczem publicznym (bezpiecznym w przeglądarce) – można go trzymać w kodzie.
import type { BankState } from "./bank";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://abusaimjedrkcxfcocuq.supabase.co";
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_3u-nqrSyp5anOkjbMcKD4g_f6MQ_nK4";

const DOC_ID = "demo";

function headers(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function fail(res: Response, what: string): Promise<never> {
  let msg = "";
  try {
    const j = (await res.json()) as { message?: string };
    msg = j?.message ?? "";
  } catch {
    msg = await res.text().catch(() => "");
  }
  throw new Error(`${what}: ${msg || `błąd ${res.status}`}`);
}

/** Wczytuje stan banku z tabeli bank_records. Zwraca null, gdy bank nie ma jeszcze danych. */
export async function loadBankState(): Promise<BankState | null> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/bank_records?id=eq.${DOC_ID}&select=data`,
    { headers: headers(), cache: "no-store" },
  );
  if (!res.ok) await fail(res, "Nie udało się wczytać danych banku");
  const rows = (await res.json()) as { data?: BankState }[];
  const data = rows?.[0]?.data;
  if (!data || !Array.isArray(data?.accounts)) return null;
  return data;
}

/** Zapisuje cały stan banku (jeden dokument JSON). */
export async function saveBankState(state: BankState): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/bank_records?on_conflict=id`, {
    method: "POST",
    headers: headers({ Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify({ id: DOC_ID, data: state, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) await fail(res, "Nie udało się zapisać danych banku");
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
  const staff = staffRes.ok ? ((await staffRes.json()) as { id: string; name: string; role: string; store_id: string }[]) : [];
  const stores = storesRes.ok ? ((await storesRes.json()) as { id: string; name: string }[]) : [];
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
