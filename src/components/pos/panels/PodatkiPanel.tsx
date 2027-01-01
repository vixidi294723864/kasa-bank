"use client";

// Zakładka „Podatki”: VAT liczony z paragonów kasy (23% wliczone w cenę) oraz PIT i ZUS (kwoty demo).
// Płatność to prawdziwy przelew z konta firmowego sklepu na konto Urzędu Skarbowego w BankSawrk.
import { Landmark, ReceiptText, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Card, Spinner } from "@/components/ui";
import { fmtPln } from "@/lib/money";
import { bankListTaxes, bankPayTax, type BankTaxBill } from "@/lib/bank-integration";
import type { PosCtx } from "../ctx";

type Kind = "VAT" | "PIT" | "ZUS";

interface TaxRow {
  kind: Kind;
  period: string;
  amount: number;
  note: string;
  paid: boolean;
  paidAt: string | null;
  paidOverride?: boolean;
}

const KIND_LABEL: Record<Kind, string> = { VAT: "VAT", PIT: "PIT (zaliczka)", ZUS: "ZUS" };
/** Stała składka ZUS w wersji demo (grosze). */
const ZUS_DEMO = 237210;

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function prevMonthKey(key: string, back: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 - back, 1);
  return monthKey(d);
}

export function PodatkiPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, toast } = pos;
  const [receipts, setReceipts] = useState<{ total: number; createdAt: string; payment: string }[]>([]);
  const [bills, setBills] = useState<BankTaxBill[]>([]);
  const [storeBalance, setStoreBalance] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [rcp, tax] = await Promise.all([
        backend.listReceipts(store.id),
        bankListTaxes().catch(() => ({ bills: [] as BankTaxBill[], storeBalance: 0 })),
      ]);
      setReceipts(rcp.map((r) => ({ total: r.total, createdAt: r.createdAt, payment: String(r.payment ?? "cash") })));
      setBills(tax.bills);
      setStoreBalance(tax.storeBalance);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Nie udało się wczytać danych podatków.");
    } finally {
      setLoaded(true);
    }
  }, [backend, store.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const currentMonth = useMemo(() => monthKey(new Date()), []);

  const months = useMemo(() => {
    const keys = new Set<string>([currentMonth, prevMonthKey(currentMonth, 1)]);
    for (const r of receipts) {
      const k = String(r.createdAt).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(k)) keys.add(k);
    }
    return [...keys].sort((a, b) => b.localeCompare(a)).slice(0, 6);
  }, [receipts, currentMonth]);

  const rowsByMonth = useMemo(() => {
    const map: Record<string, TaxRow[]> = {};
    for (const m of months) {
      const list = receipts.filter((r) => String(r.createdAt).slice(0, 7) === m);
      const cashList = list.filter((r) => r.payment === "cash");
      const cardList = list.filter((r) => r.payment !== "cash");
      const gross = list.reduce((s, r) => s + (Number(r.total) || 0), 0);
      const cashGross = cashList.reduce((s, r) => s + (Number(r.total) || 0), 0);
      const cardGross = cardList.reduce((s, r) => s + (Number(r.total) || 0), 0);
      const vat = Math.round((gross * 23) / 123);
      const cashVat = Math.round((cashGross * 23) / 123);
      const cardVat = Math.round((cardGross * 23) / 123);
      const cashPit = Math.round((cashGross - cashVat) * 0.12);
      const cardPit = Math.round((cardGross - cardVat) * 0.12);
      const base: { kind: Kind; amount: number; note: string; paidOverride?: boolean }[] = [
        { kind: "VAT", amount: vat, note: `VAT 23% z ${list.length} paragonów kasy (sprzedaż ${fmtPln(gross)})` },
        { kind: "PIT", amount: cashPit, note: `PIT gotówka (pobrany przy rozliczeniu): ${fmtPln(cashPit)}` , paidOverride: true },
        { kind: "PIT", amount: cardPit, note: `PIT karta/przelew (do zapłaty): ${fmtPln(cardPit)}` },
        { kind: "ZUS", amount: ZUS_DEMO, note: "Składki ZUS – stała kwota demo" },
      ];
      map[m] = base.map((b) => {
        const bill = bills.find((x) => x.kind === b.kind && x.period === m);
        return { ...b, period: m, paid: b.paidOverride ? true : bill?.status === "paid", paidAt: bill?.paidAt ?? null };
      });
    }
    return map;
  }, [months, receipts, bills]);

  async function payOne(row: TaxRow) {
    if (busyKey) return;
    if (row.amount <= 0) {
      setMsg({ tone: "error", text: `${row.kind} za ${row.period} wynosi 0 zł – nie ma czego płacić.` });
      return;
    }
    setBusyKey(`${row.period}-${row.kind}`);
    setMsg(null);
    try {
      const res = await bankPayTax({ kind: row.kind, period: row.period, amount: row.amount, note: row.note });
      setMsg({ tone: "success", text: res.message });
      toast(res.message);
      await load();
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error ? e.message : "Płatność nie udała się." });
    } finally {
      setBusyKey("");
    }
  }

  async function payAll(month: string) {
    if (busyKey) return;
    const rows = (rowsByMonth[month] ?? []).filter((r) => !r.paid && r.amount > 0);
    if (rows.length === 0) {
      setMsg({ tone: "error", text: `Brak nieopłaconych podatków za ${month}.` });
      return;
    }
    setBusyKey(`all-${month}`);
    setMsg(null);
    const done: string[] = [];
    const errors: string[] = [];
    for (const r of rows) {
      try {
        const res = await bankPayTax({ kind: r.kind, period: r.period, amount: r.amount, note: r.note });
        done.push(`${r.kind} ${fmtPln(r.amount)}`);
        setMsg({ tone: "success", text: res.message });
      } catch (e) {
        errors.push(`${r.kind}: ${e instanceof Error ? e.message : "błąd"}`);
      }
    }
    await load();
    if (errors.length > 0) {
      setMsg({ tone: "error", text: `Zapłacono: ${done.join(", ") || "nic"}. Błędy: ${errors.join("; ")}` });
    } else {
      const text = `Zapłacono wszystkie podatki za ${month}: ${done.join(", ")}.`;
      setMsg({ tone: "success", text });
      toast(text);
    }
    setBusyKey("");
  }

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Spinner /> Wczytuję podatki…
      </div>
    );
  }

  const cur = rowsByMonth[currentMonth] ?? [];
  const curGross = receipts.filter((r) => String(r.createdAt).slice(0, 7) === currentMonth).reduce((s, r) => s + r.total, 0);
  const curCount = receipts.filter((r) => String(r.createdAt).slice(0, 7) === currentMonth).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Podatki sklepu</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          VAT liczony z paragonów kasy. Płatność to przelew z konta firmowego sklepu na konto Urzędu Skarbowego w BankSawrk.
        </p>
      </div>

      {loadError ? <Alert tone="error">{loadError}</Alert> : null}
      {msg ? <Alert tone={msg.tone === "error" ? "error" : "success"}>{msg.text}</Alert> : null}
      {storeBalance !== null ? (
        <div className="px-1 text-xs font-medium text-slate-500">
          Saldo konta firmowego sklepu w banku: <b className="text-slate-800">{fmtPln(storeBalance)}</b>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            <ReceiptText className="h-4 w-4 text-emerald-600" /> Sprzedaż ({currentMonth})
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{fmtPln(curGross)}</div>
          <div className="text-xs text-slate-500">{curCount} paragonów kasy</div>
        </Card>
        {cur.map((r) => (
          <Card key={r.kind} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{KIND_LABEL[r.kind]}</div>
              <Badge color={r.paid ? "emerald" : r.amount > 0 ? "amber" : "slate"}>{r.paid ? "zapłacony" : r.amount > 0 ? "do zapłaty" : "0 zł"}</Badge>
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{fmtPln(r.amount)}</div>
          </Card>
        ))}
      </div>

      {months.map((m) => {
        const rows = rowsByMonth[m] ?? [];
        const unpaid = rows.filter((r) => !r.paid && r.amount > 0);
        return (
          <Card key={m} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Wallet className="h-4 w-4 text-emerald-600" /> Podatki za {m}
                {unpaid.length === 0 ? <Badge color="emerald">wszystko zapłacone</Badge> : <Badge color="amber">{unpaid.length} do zapłaty</Badge>}
              </div>
              <button
                type="button"
                onClick={() => void payAll(m)}
                disabled={Boolean(busyKey) || unpaid.length === 0}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:pointer-events-none disabled:opacity-45"
              >
                <Landmark className="h-4 w-4" /> {busyKey === `all-${m}` ? "Płacę…" : "Zapłać wszystkie"}
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => (
                <li key={r.kind} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900">
                      {KIND_LABEL[r.kind]} · {fmtPln(r.amount)}
                      {r.paid ? <span className="ml-2 text-xs font-semibold text-emerald-700">zapłacony{r.paidAt ? ` ${new Date(r.paidAt).toLocaleDateString("pl-PL")}` : ""}</span> : null}
                    </div>
                    <div className="text-xs text-slate-500">{r.note}</div>
                  </div>
                  {r.paid ? (
                    <Badge color="emerald">zapłacony w banku</Badge>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void payOne(r)}
                      disabled={Boolean(busyKey) || r.amount <= 0}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-45"
                    >
                      {busyKey === `${r.period}-${r.kind}` ? "Płacę…" : "Zapłać"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}

      <p className="px-1 text-xs font-medium text-slate-500">
        VAT = sprzedaż brutto × 23 / 123 (23% wliczone w cenę). PIT i ZUS to kwoty demo do nauki. Po zapłacie podatek ma status
        „zapłacony” w banku (zakładka „Podatki” menedżera) i widać go w historii konta firmowego sklepu.
      </p>
    </div>
  );
}
