"use client";

// Raporty właściciela (oraz rola „Podgląd raportów”): sprzedaż, VAT, płatności, gotówka, zwroty, top produkty.
import { BarChart3, Banknote, CreditCard, Coins, RotateCcw, TrendingUp, Users, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { Card, Input, cx } from "@/components/ui";
import { fmtPln, fmtPoints } from "@/lib/money";
import { buildReport, rangeFor, type RangeKey } from "@/lib/reports";
import { VAT_LABEL } from "@/lib/types";
import type { PosCtx } from "../ctx";

/** Kwota ze znakiem minus, a dla zera myślnik (żeby nie było „−0,00 zł”). */
function minus(v: number): string {
  return v > 0 ? `−${fmtPln(v)}` : "—";
}

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Dziś" },
  { key: "week", label: "Tydzień" },
  { key: "month", label: "Miesiąc" },
  { key: "all", label: "Wszystko" },
  { key: "custom", label: "Zakres dat" },
];

function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function Kpi({
  icon,
  label,
  value,
  hint,
  tone = "slate",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: "slate" | "emerald" | "amber" | "rose" | "blue";
}) {
  const tones: Record<string, string> = {
    slate: "bg-slate-900 text-white",
    emerald: "bg-emerald-600 text-white",
    amber: "bg-amber-400 text-slate-900",
    rose: "bg-rose-500 text-white",
    blue: "bg-blue-600 text-white",
  };
  return (
    <Card className="flex items-start gap-3 p-4">
      <div className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", tones[tone])}>{icon}</div>
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
        <div className="truncate text-2xl font-extrabold tabular-nums tracking-tight text-slate-900">{value}</div>
        {hint ? <div className="text-xs text-slate-500">{hint}</div> : null}
      </div>
    </Card>
  );
}

export function ReportsPanel({ pos }: { pos: PosCtx }) {
  const { receipts, refunds, customers } = pos;
  const [rangeKey, setRangeKey] = useState<RangeKey>("today");
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());

  const range = useMemo(() => rangeFor(rangeKey, new Date(), { from, to }), [rangeKey, from, to]);
  const rep = useMemo(() => buildReport(receipts, refunds, customers, range), [receipts, refunds, customers, range]);

  const maxTimeline = Math.max(1, ...rep.timeline.map((b) => b.value));
  const maxTop = Math.max(1, ...rep.topProducts.map((p) => p.qty));
  const paymentsTotal = Math.max(1, rep.paymentCard + rep.paymentCash);
  const showTimeline = rep.timeline.filter((b) => b.value > 0 || rep.timeline.length <= 24).slice(-24);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <BarChart3 className="h-6 w-6 text-emerald-600" /> Raporty sprzedaży
          </h1>
          <p className="text-sm text-slate-500">Podgląd dla właściciela i roli „Podgląd raportów”.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
            {RANGES.map((r) => (
              <button
                key={r.key}
                onClick={() => setRangeKey(r.key)}
                className={cx(
                  "h-10 cursor-pointer rounded-xl px-4 text-sm font-bold transition",
                  rangeKey === r.key ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          {rangeKey === "custom" ? (
            <div className="flex items-center gap-2">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto" aria-label="Od" />
              <span className="text-slate-400">–</span>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto" aria-label="Do" />
            </div>
          ) : null}
        </div>
      </div>

      {/* Kafelki KPI */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Kpi
          icon={<TrendingUp className="h-6 w-6" />}
          label="Sprzedaż łącznie"
          value={fmtPln(rep.salesGross)}
          hint={`Po zwrotach: ${fmtPln(rep.salesAfterRefunds)} · rabaty i promocje: ${fmtPln(rep.discountsTotal)}`}
          tone="emerald"
        />
        <Kpi icon={<BarChart3 className="h-6 w-6" />} label="Liczba paragonów" value={String(rep.receiptsCount)} hint={`Średni paragon: ${fmtPln(rep.avgBasket)}`} tone="slate" />
        <Kpi icon={<Wallet className="h-6 w-6" />} label="Gotówka w kasie" value={fmtPln(rep.cashInDrawer)} hint={`Gotówka ${fmtPln(rep.cashSales)} − zwroty gotówkowe ${fmtPln(rep.cashRefunds)}`} tone="amber" />
        <Kpi
          icon={<RotateCcw className="h-6 w-6" />}
          label="Zwroty razem"
          value={fmtPln(rep.refundsTotal)}
          hint={`${rep.refundsCount} zwrotów · punkty ${fmtPln(rep.refundsPoints)} · gotówka ${fmtPln(rep.refundsCash)}`}
          tone="rose"
        />
        <Kpi
          icon={<Coins className="h-6 w-6" />}
          label="VAT do zapłaty"
          value={fmtPln(rep.vatDueTotal)}
          hint={`VAT od sprzedaży ${fmtPln(rep.vatRows.reduce((s, r) => s + r.salesVat, 0))} − VAT od zwrotów ${fmtPln(rep.vatRows.reduce((s, r) => s + r.refundsVat, 0))}`}
          tone="blue"
        />
        <Kpi
          icon={<Users className="h-6 w-6" />}
          label="Klienci programu"
          value={String(rep.customersCount)}
          hint={`Nowi w okresie: ${rep.newCustomers} · punkty do wykorzystania: ${fmtPoints(rep.pointsLiability)}`}
          tone="slate"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* VAT */}
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-lg font-extrabold text-slate-900">Podatek VAT w rozbiciu na stawki</h2>
          <p className="mb-3 text-sm text-slate-500">VAT liczony z ceny brutto. Sprzedaż i zwroty w wybranym okresie.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Stawka</th>
                  <th className="py-2 pr-3 text-right">Sprzedaż brutto</th>
                  <th className="py-2 pr-3 text-right">Sprzedaż netto</th>
                  <th className="py-2 pr-3 text-right">VAT od sprzedaży</th>
                  <th className="py-2 pr-3 text-right">Zwroty brutto</th>
                  <th className="py-2 pr-3 text-right">VAT od zwrotów</th>
                  <th className="py-2 text-right">VAT do zapłaty</th>
                </tr>
              </thead>
              <tbody>
                {rep.vatRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      Brak sprzedaży w wybranym okresie.
                    </td>
                  </tr>
                ) : (
                  rep.vatRows.map((r) => (
                    <tr key={String(r.rate)} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex min-w-12 justify-center rounded-lg bg-slate-100 px-2 py-0.5 font-bold text-slate-800">
                          {VAT_LABEL[String(r.rate)]}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{fmtPln(r.salesGross)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-slate-600">{fmtPln(r.netSales)}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{fmtPln(r.salesVat)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-rose-700">{r.refundsGross > 0 ? `−${fmtPln(r.refundsGross)}` : "—"}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-rose-700">{r.refundsVat > 0 ? `−${fmtPln(r.refundsVat)}` : "—"}</td>
                      <td className="py-2.5 text-right font-extrabold tabular-nums text-slate-900">{fmtPln(r.vatDue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {rep.vatRows.length > 0 ? (
                <tfoot>
                  <tr className="text-base font-extrabold text-slate-900">
                    <td className="py-3 pr-3">Razem</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{fmtPln(rep.vatRows.reduce((s, r) => s + r.salesGross, 0))}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{fmtPln(rep.vatRows.reduce((s, r) => s + r.netSales, 0))}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{fmtPln(rep.vatRows.reduce((s, r) => s + r.salesVat, 0))}</td>
                    <td className="py-3 pr-3 text-right tabular-nums text-rose-700">{minus(rep.vatRows.reduce((s, r) => s + r.refundsGross, 0))}</td>
                    <td className="py-3 pr-3 text-right tabular-nums text-rose-700">{minus(rep.vatRows.reduce((s, r) => s + r.refundsVat, 0))}</td>
                    <td className="py-3 text-right tabular-nums text-emerald-700">{fmtPln(rep.vatDueTotal)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </Card>

        {/* Płatności */}
        <Card className="p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Płatności</h2>
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <CreditCard className="h-4 w-4 text-blue-600" /> Karta
                </span>
                <span className="font-extrabold tabular-nums text-slate-900">{fmtPln(rep.paymentCard)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-blue-500" style={{ width: `${(rep.paymentCard / paymentsTotal) * 100}%` }} />
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <Banknote className="h-4 w-4 text-amber-600" /> Gotówka
                </span>
                <span className="font-extrabold tabular-nums text-slate-900">{fmtPln(rep.paymentCash)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-amber-400" style={{ width: `${(rep.paymentCash / paymentsTotal) * 100}%` }} />
              </div>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center text-sm">
              <div>
                <div className="text-xs text-slate-500">Sprzedaż gotówkowa</div>
                <div className="font-extrabold tabular-nums text-slate-900">{fmtPln(rep.cashSales)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Zwroty gotówkowe</div>
                <div className="font-extrabold tabular-nums text-rose-700">−{fmtPln(rep.cashRefunds)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Gotówka w kasie</div>
                <div className="font-extrabold tabular-nums text-emerald-700">{fmtPln(rep.cashInDrawer)}</div>
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">
              Punkty w okresie: naliczone <b>{fmtPoints(rep.pointsEarned)}</b>, użyte do zapłaty <b>{fmtPln(rep.pointsUsedValue)}</b>, wrócone przy zwrotach{" "}
              <b>{fmtPoints(rep.pointsRefunded)}</b>.
            </div>
          </div>
        </Card>

        {/* Sprzedaż w czasie */}
        <Card className="p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Sprzedaż w czasie</h2>
          <p className="text-sm text-slate-500">Wartość paragonów w kolejnych {rep.timeline.length > 24 ? "dniach (ostatnie 24)" : "godzinach/dniach"}.</p>
          {showTimeline.length === 0 ? (
            <div className="grid h-44 place-items-center text-sm text-slate-400">Brak danych w tym okresie.</div>
          ) : (
            <div className="mt-4 flex h-44 items-end gap-1 sm:gap-1.5">
              {showTimeline.map((b, i) => (
                <div key={i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${b.label}: ${fmtPln(b.value)} (${b.count} par.)`}>
                  <div
                    className={cx("w-full rounded-t-md transition group-hover:opacity-80", b.value > 0 ? "bg-emerald-500" : "bg-slate-100")}
                    style={{ height: `${b.value > 0 ? Math.max(4, (b.value / maxTimeline) * 100) : 2}%` }}
                  />
                  <span className="max-w-full truncate text-[9px] font-medium text-slate-400 sm:text-[10px]">{b.label}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Top produkty */}
        <Card className="p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Najlepiej sprzedające się produkty</h2>
          <p className="mb-3 text-sm text-slate-500">Ilość sprzedana (szt. lub kg) pomniejszona o zwroty.</p>
          {rep.topProducts.length === 0 ? (
            <div className="grid h-32 place-items-center text-sm text-slate-400">Brak sprzedaży w tym okresie.</div>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {rep.topProducts.map((p, i) => (
                <li key={p.productId} className="flex items-center gap-3">
                  <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-xl text-sm font-extrabold", i === 0 ? "bg-amber-400 text-slate-900" : i < 3 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600")}>
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-slate-900">{p.name}</div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(p.qty / maxTop) * 100}%` }} />
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    <div className="font-extrabold tabular-nums text-slate-900">{String(Math.round(p.qty * 1000) / 1000).replace(".", ",")}</div>
                    <div className="text-xs tabular-nums text-slate-500">{fmtPln(p.revenue)}</div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
