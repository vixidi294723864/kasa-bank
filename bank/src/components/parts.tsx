"use client";

import { cx } from "./ui";
import type { BankCard, Tx, TxType } from "@/lib/bank";
import { TX_LABEL } from "@/lib/bank";
import { fmtDateTime, fmtPln } from "@/lib/format";

// EAN-13: pierwszy znak ustala parzystość sześciu cyfr po lewej.
const left = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const right = left.map(bits => [...bits].map(bit => bit === "0" ? "1" : "0").join(""));

export function Barcode({ value, height = 56 }: { value: string; height?: number }) {
  if (!/^[0-9]{13}$/.test(value)) return <span>{value}</span>;
  const digits = [...value].map(Number);
  const pattern = parity[digits[0]];
  const first = digits.slice(1,7).map((d,i) => pattern[i] === "L" ? left[d] : [...right[d]].reverse().join("")).join("");
  const last = digits.slice(7).map(d => right[d]).join("");
  const bits = "101" + first + "01010" + last + "101";
  return (
    <div data-barcode={value} className="w-fit max-w-full bg-white text-center">
      <svg role="img" aria-label={`Kod kreskowy ${value}`} width="226" height={height} viewBox="0 0 113 28" className="max-w-full" shapeRendering="crispEdges">
        {[...bits].map((bit,i) => bit === "1" ? <rect key={i} x={11+i} width="1" height="28" fill="black"/> : null)}
      </svg>
      <div className="font-mono text-xs font-semibold tracking-widest">{value}</div>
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
        <button type="button" onClick={() => {
          const code = document.querySelector<HTMLElement>(`[data-barcode="${card.barcode}"]`);
          if (!code) return;
          code.classList.add("print-code");
          try { window.print(); } finally { code.classList.remove("print-code"); }
        }} className="h-10 cursor-pointer rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700 hover:bg-red-50">
          Wydrukuj kod kreskowy
        </button>
      </div>
    </div>
  );
}
