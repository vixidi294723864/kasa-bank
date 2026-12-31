"use client";

import { cx } from "./ui";
import type { BankCard, Tx, TxType } from "@/lib/bank";
import { TX_LABEL } from "@/lib/bank";
import { fmtDateTime, fmtPln } from "@/lib/format";

/** Prosty, powtarzalny rysunek kodu kreskowego z cyfr (do wydruku). */
export function Barcode({ value, height = 56 }: { value: string; height?: number }) {
  const digits = value.replace(/\D/g, "").split("").map(Number);
  const bars: { w: number; dark: boolean }[] = [];
  for (const d of digits) {
    bars.push({ w: 1 + (d % 3), dark: true });
    bars.push({ w: 1 + ((d + 1) % 2), dark: false });
    bars.push({ w: 1 + ((d + 2) % 3), dark: true });
    bars.push({ w: 1, dark: false });
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-stretch overflow-hidden rounded bg-white p-1" style={{ height }} aria-label={`Kod kreskowy ${value}`}>
        {bars.map((b, i) => (
          <span
            key={i}
            style={{ width: `${b.w * 2}px` }}
            className={b.dark ? "bg-slate-900" : "bg-white"}
          />
        ))}
      </div>
      <div className="font-mono text-xs font-semibold tracking-widest text-slate-700">{value}</div>
    </div>
  );
}

export function TxRow({ tx }: { tx: Tx }) {
  const income = tx.amount > 0;
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5">
      <div className="min-w-0">
        <div className="truncate text-sm font-bold text-slate-900">{tx.title}</div>
        <div className="truncate text-xs text-slate-500">
          {fmtDateTime(tx.createdAt)} · {TX_LABEL[tx.type as TxType] ?? tx.type} · {tx.counterparty}
        </div>
      </div>
      <div className={cx("shrink-0 text-sm font-extrabold tabular-nums", income ? "text-emerald-700" : "text-slate-900")}>
        {income ? "+" : "−"}
        {fmtPln(Math.abs(tx.amount))}
      </div>
    </li>
  );
}

export function CardView({ card, accountName, onToggle, busy }: { card: BankCard; accountName: string; onToggle: () => void; busy: boolean }) {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-base font-extrabold tracking-wider text-slate-900">
            {card.number.replace(/(\d{4})(?=\d)/g, "$1 ")}
          </div>
          <div className="text-xs text-slate-500">{accountName}</div>
        </div>
        <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-bold", card.active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700")}>
          {card.active ? "Aktywna" : "Zablokowana"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <div className="text-xs font-semibold text-slate-500">PIN karty</div>
          <div className="font-mono text-lg font-extrabold tracking-widest text-slate-900">{card.pin}</div>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <div className="text-xs font-semibold text-slate-500">Limity</div>
          <div className="font-bold text-slate-900">
            {fmtPln(card.limitSingle)} / transakcja
          </div>
          <div className="text-xs text-slate-600">{fmtPln(card.limitDaily)} / dzień</div>
        </div>
      </div>
      <Barcode value={card.barcode} />
      <div className="flex flex-wrap gap-2 no-print">
        <button type="button" onClick={onToggle} disabled={busy} className="h-10 cursor-pointer rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700 hover:bg-red-50 disabled:opacity-50">
          {card.active ? "Zablokuj kartę" : "Odblokuj kartę"}
        </button>
        <button type="button" onClick={() => window.print()} className="h-10 cursor-pointer rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700 hover:bg-red-50">
          Wydrukuj kod kreskowy
        </button>
      </div>
    </div>
  );
}
