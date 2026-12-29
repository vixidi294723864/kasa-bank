"use client";

// Historia paragonów. Sprzedawca widzi swoje paragony z dzisiejszej zmiany, menedżer i właściciel – wszystkie.
import { Banknote, CreditCard, Eye, ReceiptText, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptModal } from "@/components/pos/SaleModals2";
import { Badge, Card, EmptyState, Input, cx } from "@/components/ui";
import { fmtDate, fmtPln, fmtTime } from "@/lib/money";
import type { Receipt } from "@/lib/types";
import type { PosCtx } from "../ctx";

export function HistoryPanel({ pos }: { pos: PosCtx }) {
  const { receipts, staff, store } = pos;
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => {
    const today = new Date().toDateString();
    const q = query.trim().toLowerCase();
    return receipts
      .filter((r) => {
        if (staff.role === "seller") {
          if (r.staffId !== staff.id) return false;
          if (new Date(r.createdAt).toDateString() !== today) return false;
        }
        if (!q) return true;
        return (
          r.number.toLowerCase().includes(q) ||
          (r.customerName ?? "").toLowerCase().includes(q) ||
          (r.customerNumber ?? "").includes(q) ||
          r.staffName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [receipts, staff, query]);

  const opened = receipts.find((r) => r.id === openId) ?? null;

  const sum = list.reduce((s, r) => s + r.total, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{staff.role === "seller" ? "Moje paragony (dzisiejsza zmiana)" : "Paragony sklepu"}</h1>
          <p className="text-sm text-slate-500">
            {list.length} paragonów · łącznie <b className="text-slate-700">{fmtPln(sum)}</b>
          </p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nr paragonu, klient, kasjer" className="pl-10" />
        </div>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<ReceiptText className="h-10 w-10" />} title="Brak paragonów" text="Paragony pojawią się tu po pierwszej sprzedaży." />
        </Card>
      ) : (
        <div className="grid gap-2">
          {list.slice(0, 200).map((r) => (
            <button
              key={r.id}
              onClick={() => setOpenId(r.id)}
              className="flex cursor-pointer items-center gap-4 rounded-2xl bg-white px-4 py-3 text-left shadow-sm ring-1 ring-slate-200/70 transition hover:ring-emerald-300"
            >
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
                {r.payment === "cash" ? <Banknote className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-900">Nr {r.number}</span>
                  {r.refundedTotal > 0 ? <Badge color="rose">zwrócono {fmtPln(r.refundedTotal)}</Badge> : null}
                  {r.customerName ? <Badge color="emerald">{r.customerName}</Badge> : null}
                </div>
                <div className="text-xs text-slate-500">
                  {fmtDate(r.createdAt)} {fmtTime(r.createdAt)} · {r.staffName} · {r.items.length} poz. · {r.payment === "cash" ? "gotówka" : "karta"}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={cx("text-lg font-extrabold tabular-nums text-slate-900")}>{fmtPln(r.total)}</div>
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Eye className="h-3.5 w-3.5" /> podgląd
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {opened ? (
        <ReceiptModal
          receipt={opened as Receipt}
          store={store}
          title={`Paragon nr ${opened.number}`}
          subtitle={`${fmtDate(opened.createdAt)} ${fmtTime(opened.createdAt)} · ${opened.staffName}`}
          onClose={() => setOpenId(null)}
          closeLabel="Zamknij"
        />
      ) : null}
    </div>
  );
}
