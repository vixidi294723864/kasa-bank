"use client";

// Zakładka „Wypłaty”: czysta tabela do odczytu (osoba, stawka, godziny zwykłe i nadgodziny,
// suma premii/dodatków/kar, wypłata). Dostęp: właściciel i menedżer. Menedżer widzi tylko sumy
// (bez opisów premii i kar) oraz pracowników i siebie. Właściciel nie ma płacy i nie jest na liście.
import { Banknote, CalendarDays } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Card, EmptyState, Spinner, cx } from "@/components/ui";
import { fmtPln } from "@/lib/money";
import { canOpenPayouts, canViewPayRow } from "@/lib/permissions";
import {
  calcPeriodPay,
  dayKeyOf,
  fmtHours,
  grantStatusNow,
  isPaidRole,
  normalizeWorkSettings,
  OVERTIME_STATUS_LABEL,
  PAY_PERIOD_LABEL,
  payPeriodBounds,
  poolSummary,
  roleLabel,
  roleRateFor,
  weekStartDay,
  type PayPeriodKind,
} from "@/lib/work";
import { loadOvertimeGrants, loadPayBonusesView, loadWorkSettings } from "@/lib/work-actions";
import { bankListPayoutOrders, bankOrderPayouts, bankCompanyBalance, type BankPayoutOrder } from "@/lib/bank-integration";
import type { OvertimeGrant, Shift, Staff, WorkSettings } from "@/lib/types";
import type { PosCtx } from "../ctx";

const PERIOD_ORDER: PayPeriodKind[] = ["all", "currentMonth", "prevMonth", "week", "day", "range"];

export function WyplatyPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, staffList } = pos;
  const allowed = canOpenPayouts(staff);

  const [shifts, setShifts] = useState<Shift[]>([]);
  const [settings, setSettings] = useState<WorkSettings>(() => normalizeWorkSettings(null));
  const [bonusTotals, setBonusTotals] = useState<Record<string, number>>({});
  const [grants, setGrants] = useState<OvertimeGrant[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [orders, setOrders] = useState<BankPayoutOrder[]>([]);
  const [companyBalance, setCompanyBalance] = useState<{ balance: number; asOf: string } | null>(null);
  const [companyError, setCompanyError] = useState("");
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMsg, setOrderMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const todayKey = useMemo(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }, []);
  const [period, setPeriod] = useState<PayPeriodKind>("currentMonth");
  const [rangeFrom, setRangeFrom] = useState(todayKey);
  const [rangeTo, setRangeTo] = useState(todayKey);

  const load = useCallback(async () => {
    try {
      const [s, ws, bonuses, gs] = await Promise.all([
        backend.listShifts(store.id),
        loadWorkSettings(backend, store.id),
        loadPayBonusesView(staff, backend, store.id, staffList),
        loadOvertimeGrants(backend, store.id),
      ]);
      setShifts(s);
      setSettings(ws);
      setBonusTotals(bonuses.totals);
      setGrants(gs);
      setLoadError("");
      try {
        setOrders(await bankListPayoutOrders());
      } catch {
        // Bank chwilowo niedostępny – wypłaty z kasy nadal działają, tylko status zleceń się nie wczyta.
      }
      try {
        const cb = await bankCompanyBalance();
        setCompanyBalance({ balance: cb.balance, asOf: cb.asOf });
        setCompanyError("");
      } catch (e) {
        setCompanyBalance(null);
        setCompanyError(e instanceof Error ? e.message : "Nie udało się pobrać salda firmowego.");
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Nie udało się wczytać wypłat.");
    } finally {
      setLoaded(true);
    }
  }, [backend, store.id, staff, staffList]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const bounds = useMemo(
    () => payPeriodBounds(period, new Date(), { from: rangeFrom, to: rangeTo }),
    [period, rangeFrom, rangeTo],
  );

  const rows = useMemo(() => {
    if (!allowed) return [];
    const list = staffList
      .filter((s) => isPaidRole(s.role) && canViewPayRow(staff, s))
      .sort((a, b) => {
        const order: Record<Staff["role"], number> = { owner: 0, manager: 1, seller: 2, viewer: 3 };
        return order[a.role] - order[b.role] || a.name.localeCompare(b.name, "pl");
      });
    return list.map((s) => {
      const rate = roleRateFor(settings, s.role);
      const bonusesNet = bonusTotals[s.id] ?? 0;
      const calc = calcPeriodPay({
        staffId: s.id,
        hourlyRate: rate,
        overtimeMultiplierPercent: settings.overtimeMultiplierPercent,
        bonusesNet,
        shifts,
        fromIso: bounds.fromIso,
        toIso: bounds.toIso,
      });
      return { staff: s, rate, calc, bonusesNet };
    });
  }, [allowed, staffList, staff, settings, bonusTotals, shifts, bounds]);

  async function orderPayouts() {
    if (orderBusy) return;
    const items = rows
      .filter((r) => r.calc.total > 0)
      .map((r) => ({ staffId: r.staff.id, name: r.staff.name, amount: r.calc.total }));
    if (items.length === 0) {
      setOrderMsg({ tone: "error", text: "Brak kwot do wypłaty w wybranym okresie." });
      return;
    }
    setOrderBusy(true);
    setOrderMsg(null);
    try {
      const cb = await bankCompanyBalance();
      setCompanyBalance({ balance: cb.balance, asOf: cb.asOf });
      setCompanyError("");
    } catch (e) {
      setCompanyError(e instanceof Error ? e.message : "Nie udało się pobrać salda firmowego.");
    }
    try {
      const periodLabel = PAY_PERIOD_LABEL[period];
      const res = await bankOrderPayouts({ period: periodLabel, items });
      setOrderMsg({ tone: "success", text: `${res.message} Zlecenie nr ${res.order.id}.` });
      setOrders(await bankListPayoutOrders().catch(() => [res.order, ...orders]));
    } catch (e) {
      setOrderMsg({ tone: "error", text: e instanceof Error ? e.message : "Nie udało się zlecić wypłat." });
    } finally {
      setOrderBusy(false);
    }
  }

  if (!allowed) {
    return (
      <Card>
        <EmptyState icon={<CalendarDays className="h-10 w-10" />} title="Brak dostępu do wypłat" text="Wypłaty widzi tylko właściciel i menedżer." />
      </Card>
    );
  }

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Spinner /> Wczytuję wypłaty…
      </div>
    );
  }
  if (loadError) return <Alert tone="error">{loadError}</Alert>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Wypłaty</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {staff.role === "owner"
              ? "Tabela do odczytu. Właściciel nie ma płacy. Premie, dodatki i kary ustawiasz w zakładce „Płace”."
              : "Tabela do odczytu. Widzisz pracowników i siebie; premie i kary tylko jako sumę."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {PERIOD_ORDER.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setPeriod(k)}
              className={cx(
                "h-9 cursor-pointer rounded-xl px-3 text-sm font-bold transition",
                period === k ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100",
              )}
            >
              {PAY_PERIOD_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      {period === "range" ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
            <CalendarDays className="h-4 w-4 text-slate-400" /> Zakres dat
          </span>
          <label className="flex items-center gap-2 text-slate-600">
            od
            <input
              type="date"
              value={rangeFrom}
              onChange={(e) => setRangeFrom(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-600">
            do
            <input
              type="date"
              value={rangeTo}
              onChange={(e) => setRangeTo(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Osoba</th>
                <th className="px-4 py-3 text-right">Stawka</th>
                <th className="px-4 py-3 text-right">Godziny zwykłe</th>
                <th className="px-4 py-3 text-right">Nadgodziny</th>
                <th className="px-4 py-3 text-right">Premie, dodatki i kary (suma)</th>
                <th className="px-4 py-3 text-right">Wypłata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    Brak osób do rozliczenia.
                  </td>
                </tr>
              ) : (
                rows.map(({ staff: s, rate, calc, bonusesNet }) => (
                  <tr key={s.id} className="align-middle">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{s.name}</span>
                        <Badge color={s.role === "seller" ? "blue" : "violet"}>{roleLabel(s.role)}</Badge>
                        {s.id === staff.id ? <Badge color="amber">Ty</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800">
                      {rate > 0 ? `${fmtPln(rate)}/h` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800">{fmtHours(calc.regularHours)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800">
                      {calc.overtimeHours > 0 ? (
                        <>
                          {fmtHours(calc.overtimeHours)}
                          <div className="text-xs font-medium text-slate-500">{fmtPln(calc.overtimePay)}</div>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className={cx(
                        "px-4 py-3 text-right font-semibold tabular-nums",
                        bonusesNet < 0 ? "text-rose-600" : bonusesNet > 0 ? "text-emerald-700" : "text-slate-500",
                      )}
                    >
                      {bonusesNet === 0 ? "—" : `${bonusesNet > 0 ? "+" : "−"}${fmtPln(Math.abs(bonusesNet))}`}
                    </td>
                    <td className="px-4 py-3 text-right text-base font-extrabold tabular-nums text-slate-900">{fmtPln(calc.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-4">
        <div className="text-sm font-extrabold text-slate-900">Saldo konta firmowego sklepu (BankSawrk)</div>
        {companyError ? (
          <div className="mt-1 text-sm text-rose-600">{companyError}</div>
        ) : companyBalance ? (
          <div className="mt-1 text-sm text-slate-700">
            {fmtPln(companyBalance.balance)} · stan na {new Date(companyBalance.asOf).toLocaleString("pl-PL")} (czas banku)
          </div>
        ) : (
          <div className="mt-1 text-sm text-slate-500">Ładowanie…</div>
        )}
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-extrabold text-slate-900">Wypłaty przez BankSawrk</div>
            <p className="mt-1 max-w-2xl text-xs font-medium text-slate-500">
              Zlecenie tworzy wypłaty dla pracowników sklepu z kwotami netto z kasy (stawka × godziny + premie i dodatki − kary, okres:
              {" "}{PAY_PERIOD_LABEL[period]}). Bank przelewa je z konta firmowego sklepu na konta osobiste pracowników. Pracownik bez konta w banku
              zobaczy status „brak konta”.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void orderPayouts()}
            disabled={orderBusy || rows.length === 0}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:pointer-events-none disabled:opacity-45"
          >
            <Banknote className="h-4 w-4" /> {orderBusy ? "Zlecam…" : "Zleć wypłaty"}
          </button>
        </div>
        {orderMsg ? (
          <div className={orderMsg.tone === "error" ? "mt-3" : "mt-3"}>
            <Alert tone={orderMsg.tone === "error" ? "error" : "success"}>{orderMsg.text}</Alert>
          </div>
        ) : null}
        {orders.length > 0 ? (
          <div className="mt-3 space-y-1.5">
            {orders.slice(0, 3).map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-200 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-800">Zlecenie {o.id}</span>
                  <span className="text-slate-500">{new Date(o.createdAt).toLocaleString("pl-PL")} · {o.period || "—"}</span>
                  <Badge color={o.status === "paid" ? "emerald" : o.status === "partial" ? "amber" : "rose"}>
                    {o.status === "paid" ? "wykonane" : o.status === "partial" ? "częściowo wykonane" : "nieudane"}
                  </Badge>
                </div>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-slate-600">
                  {o.items.map((it) => (
                    <li key={it.staffId}>
                      <span className="font-semibold text-slate-800">{it.name}</span> {fmtPln(it.amount)} –{" "}
                      {it.status === "paid" ? "wypłacono" : it.status === "no_account" ? "brak konta w banku" : it.message}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      {(() => {
        const nowMs = Date.now();
        const today = dayKeyOf(nowMs);
        const pool = poolSummary(grants, today, settings, nowMs);
        const weekGrants = grants
          .filter((g) => g.day >= weekStartDay(today))
          .sort((a, b) => b.day.localeCompare(a.day) || b.createdAt.localeCompare(a.createdAt));
        return (
          <Card className="p-4">
            <div className="text-sm font-extrabold text-slate-900">Wspólna pula nadgodzin (ten tydzień)</div>
            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold text-slate-600">
              <span>Pula: <span className="text-slate-900">{fmtHours(pool.poolMinutes / 60)}</span></span>
              <span>Zaakceptowane: <span className="text-emerald-700">{fmtHours(pool.acceptedMinutes / 60)}</span></span>
              <span>Oczekujące: <span className="text-amber-700">{fmtHours(pool.pendingMinutes / 60)}</span></span>
              <span>Zostało: <span className="text-slate-900">{fmtHours(pool.remainingMinutes / 60)}</span></span>
            </div>
            {weekGrants.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {weekGrants.map((g) => {
                  const st = grantStatusNow(g, nowMs);
                  const who = staffList.find((s) => s.id === g.staffId)?.name ?? "—";
                  return (
                    <li key={g.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {who}: {fmtHours(g.minutes / 60)} · {g.day}
                      <Badge color={st === "pending" ? "amber" : st === "rejected" ? "rose" : st === "auto_accepted" ? "blue" : "emerald"}>
                        {OVERTIME_STATUS_LABEL[st]}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mt-1 text-xs text-slate-500">Brak zleceń nadgodzin w tym tygodniu.</div>
            )}
          </Card>
        );
      })()}

      <div className="px-1 text-xs font-medium text-slate-500">
        Godziny z raportów oddanych i zatwierdzonych (okres wg daty zamknięcia zmiany). Nadgodziny płatne stawką ×{" "}
        {String(settings.overtimeMultiplierPercent / 100).replace(".", ",")}. Premie, dodatki i kary rozliczane są kwotą netto.
      </div>
    </div>
  );
}
