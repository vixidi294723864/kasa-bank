"use client";

import { useState, useEffect } from "react";
import { command } from "@/lib/command";
import { activeTariff, fxQuote, fxTable, accountStatement, spendAnalysis, saveRecipient, updateRecipient, deleteRecipient, toggleRecipientFavorite, qrPayload, parseQrPayload, setCardControls, atmWithdraw, atmDeposit, openTellerShift, closeTellerShift, createServiceTicket, assignServiceTicket, updateServiceTicket, submitComplaint, assignComplaint, recommendComplaint, decideComplaint, markNotificationRead, markAllNotificationsRead, bankDashboard, companyBalance, audit, type Currency, type Recipient } from "@/lib/bank";
import { Badge, Btn, Card, Field, Input, SectionTitle, Select, cx } from "./ui";
import { fmtCur, fmtDate, fmtDateTime, fmtPln, parsePln } from "@/lib/format";
import type { BankCtx } from "./ctx";

const FOREIGN: Exclude<Currency, "PLN">[] = ["EUR", "USD", "GBP"];

export function CurrencyPanel({ ctx }: { ctx: BankCtx }) {
  const { state, run, busy, now } = ctx;
  const all = ctx.accounts.filter((a) => a.ownerType === "client");
  const [openCurrency, setOpenCurrency] = useState<Exclude<Currency, "PLN">>("EUR");
  const [fromId, setFromId] = useState(all[0]?.id ?? "");
  const [toId, setToId] = useState(all.find((a) => (a.currency ?? "PLN") !== "PLN")?.id ?? all[0]?.id ?? "");
  const [amountStr, setAmountStr] = useState("");
  const from = all.find((a) => a.id === fromId);
  const to = all.find((a) => a.id === toId);
  const fromCur = (from?.currency ?? "PLN") as Currency;
  const toCur = (to?.currency ?? "PLN") as Currency;
  const amount = parsePln(amountStr);
  const valid = Boolean(from && to && from.id !== to.id && fromCur !== toCur && amount !== null && amount > 0);
  const quote = valid ? fxQuote(fromCur, toCur, now) : null;
  const tariff = activeTariff(state, now);
  const gross = valid && quote ? Math.floor((amount ?? 0) * quote.rate) : 0;
  const fee = tariff.fxFeePercent > 0 ? Math.round((gross * tariff.fxFeePercent) / 100) : 0;
  const received = gross - fee;
  const exchanges = (state.exchanges ?? []).filter((x) => x.clientId === ctx.actor.id);

  return (
    <>
      <SectionTitle sub="Otwórz rachunek w EUR, USD albo GBP. Wymiana kursu jest symulowana i stała w ciągu dnia bankowego (Europe/Warsaw).">
        Konta walutowe i kantor
      </SectionTitle>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <div className="font-extrabold text-slate-900">Dodaj konto walutowe</div>
          <Field label="Waluta">
            <Select value={openCurrency} disabled={busy} onChange={(e) => setOpenCurrency(e.target.value as Exclude<Currency, "PLN">)}>
              {FOREIGN.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Btn
            disabled={busy}
            onClick={() => void run(() => command("openCurrencyAccount", { currency: openCurrency }))}
          >
            Otwórz konto {openCurrency}
          </Btn>
          <div className="text-xs text-slate-500">
            Kursy kupna/sprzedaży (aktualizacja: {fmtDateTime(now.toISOString())}, stałe w dniu bankowym):
            <table className="mt-2 w-full text-left text-sm">
              <thead><tr><th>Waluta</th><th className="text-right">Kupno</th><th className="text-right">Sprzedaż</th><th className="text-right">Spread</th></tr></thead>
              <tbody>
                {fxTable(now).map((q) => (
                  <tr key={q.currency}><td>{q.currency}</td><td className="text-right">{q.buy.toFixed(4)}</td><td className="text-right">{q.sell.toFixed(4)}</td><td className="text-right">{(q.sell - q.buy).toFixed(4)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="space-y-3 p-5">
          <div className="font-extrabold text-slate-900">Wymiana walut</div>
          <Field label="Z rachunku">
            <Select value={fromId} disabled={busy} onChange={(e) => setFromId(e.target.value)}>
              {all.map((a) => (
                <option key={a.id} value={a.id}>{a.name} · {fmtCur(a.balance, a.currency)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Na rachunek">
            <Select value={toId} disabled={busy} onChange={(e) => setToId(e.target.value)}>
              {all.map((a) => (
                <option key={a.id} value={a.id}>{a.name} · {fmtCur(a.balance, a.currency)}</option>
              ))}
            </Select>
          </Field>
          <Field label={`Kwota (${fromCur})`}>
            <Input value={amountStr} disabled={busy} onChange={(e) => setAmountStr(e.target.value)} placeholder="np. 100,00" inputMode="decimal" />
          </Field>
          {valid && quote ? (
            <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
              Kurs: {quote.rate.toFixed(4)} · opłata: {fmtCur(fee, toCur)} · otrzymasz: <b>{fmtCur(received, toCur)}</b> · saldo po wymianie: {fmtCur((from?.balance ?? 0) - (amount ?? 0), fromCur)} → {fmtCur((to?.balance ?? 0) + received, toCur)}
              {tariff.fxFeePercent > 0 ? ` (taryfa ${tariff.fxFeePercent}%)` : " (opłata 0%)"}
            </div>
          ) : null}
          <Btn
            disabled={busy || !valid || !quote}
            onClick={() =>
              void run(() => {
                if (!valid || !quote || !from || !to) throw new Error("Wybierz dwa różne rachunki w różnych walutach i podaj kwotę.");
                return command("exchangeCurrency", {
                  fromAccountId: from.id,
                  toAccountId: to.id,
                  amount: amount!,
                  expectedDay: quote.day,
                  expectedRate: quote.rate,
                });
              })
            }
          >
            Wymień
          </Btn>
        </Card>
      </div>
      {exchanges.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-sm font-extrabold text-slate-700">Historia wymian</div>
          <table className="w-full text-left text-sm">
            <thead><tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">Kierunek</th><th className="px-3 py-2 text-right">Kwota</th><th className="px-3 py-2 text-right">Kurs</th><th className="px-3 py-2 text-right">Otrzymano</th></tr></thead>
            <tbody>
              {exchanges.map((x) => (
                <tr key={x.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{fmtDate(x.createdAt)}</td>
                  <td className="px-3 py-2">{x.fromCurrency}→{x.toCurrency}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtCur(x.amount, x.fromCurrency)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{x.rate.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtCur(x.received, x.toCurrency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </>
  );
}

export function TariffPanel({ ctx }: { ctx: BankCtx }) {
  const { state, run, busy, now } = ctx;
  const current = activeTariff(state, now);
  const [cardFeePercent, setCardFeePercent] = useState(String(current.cardFeePercent));
  const [fxFeePercent, setFxFeePercent] = useState(String(current.fxFeePercent));
  const [transferFee, setTransferFee] = useState((current.transferFee / 100).toFixed(2).replace(".", ","));
  const [atmFee, setAtmFee] = useState((current.atmFee / 100).toFixed(2).replace(".", ","));
  const [monthlyFee, setMonthlyFee] = useState((current.monthlyFee / 100).toFixed(2).replace(".", ","));
  const [note, setNote] = useState("");
  const num = (v: string) => Number(v.replace(",", "."));
  const tariffs = [...(state.tariffs ?? [])].sort((a, b) => b.version - a.version);
  const reports = [...(state.cardReports ?? [])].sort((a, b) => b.day.localeCompare(a.day));
  const cash = [...(state.cashSettlements ?? [])].sort((a, b) => b.day.localeCompare(a.day));

  return (
    <>
      <SectionTitle sub="Taryfa jest wersjonowana i obowiązuje od wskazanego czasu bankowego. Domyślne wszystkie opłaty są 0. Zmiana taryfy nie przelicza historii.">
        Taryfy i opłaty
      </SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="text-sm text-slate-600">
          Obowiązuje wersja {current.version} · prowizja kartowa {current.cardFeePercent}% · wymiana {current.fxFeePercent}% · przelew {fmtPln(current.transferFee)} · bankomat {fmtPln(current.atmFee)} · miesięczna {fmtPln(current.monthlyFee)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prowizja kartowa (%)"><Input value={cardFeePercent} disabled={busy} onChange={(e) => setCardFeePercent(e.target.value)} /></Field>
          <Field label="Opłata za wymianę walut (%)"><Input value={fxFeePercent} disabled={busy} onChange={(e) => setFxFeePercent(e.target.value)} /></Field>
          <Field label="Opłata za przelew (zł)"><Input value={transferFee} disabled={busy} onChange={(e) => setTransferFee(e.target.value)} /></Field>
          <Field label="Opłata bankomatowa (zł)"><Input value={atmFee} disabled={busy} onChange={(e) => setAtmFee(e.target.value)} /></Field>
          <Field label="Opłata miesięczna pakietu (zł)"><Input value={monthlyFee} disabled={busy} onChange={(e) => setMonthlyFee(e.target.value)} /></Field>
          <Field label="Notatka"><Input value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <Btn
          disabled={busy}
          onClick={() =>
            void run(() => {
              const t = parsePln(transferFee) ?? 0;
              const a = parsePln(atmFee) ?? 0;
              const m = parsePln(monthlyFee) ?? 0;
              return command("saveTariff", {
                cardFeePercent: num(cardFeePercent),
                fxFeePercent: num(fxFeePercent),
                transferFee: t,
                atmFee: a,
                monthlyFee: m,
                note,
              });
            })
          }
        >
          Zapisz nową wersję taryfy
        </Btn>
        <div className="text-xs text-slate-500">Historia wersji: {tariffs.map((t) => `v${t.version} (${t.status}, od ${fmtDate(t.effectiveFrom)})`).join(", ")}</div>
        {tariffs.filter((t) => t.status === "draft").length > 0 ? (
          <div className="mt-2 space-y-1">
            <div className="text-xs font-bold">Szkice do aktywacji:</div>
            {tariffs.filter((t) => t.status === "draft").map((t) => (
              <div key={t.id} className="flex items-center justify-between text-xs">
                <span>v{t.version} · {t.note || "bez notatki"}</span>
                <Btn size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => command("activateTariff", { tariffId: t.id }))}>Aktywuj</Btn>
              </div>
            ))}
          </div>
        ) : null}
        <div className="mt-2 text-xs text-slate-500">Podgląd przykładu: aktywna taryfa v{activeTariff(state, now).version} → miesięczna {fmtPln(activeTariff(state, now).monthlyFee)}, prowizja kartowa {activeTariff(state, now).cardFeePercent}%.</div>
      </Card>

      <SectionTitle sub="Wieczorny raport rozliczeniowy sprzedaży kartą jest tylko zestawieniem. Środki netto trafiają na konto sklepu natychmiast po zakupie.">
        Raporty kartowe
      </SectionTitle>
      <Card className="overflow-hidden">
        {reports.length === 0 ? (
          <div className="p-4 text-sm text-slate-500">Brak zamkniętych raportów dziennych.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead><tr><th className="px-3 py-2">Dzień</th><th className="px-3 py-2 text-right">Liczba</th><th className="px-3 py-2 text-right">Brutto</th><th className="px-3 py-2 text-right">Prowizja</th><th className="px-3 py-2 text-right">Netto</th></tr></thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{r.day}</td>
                  <td className="px-3 py-2 text-right">{r.count}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(r.gross)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(r.fee)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(r.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <SectionTitle sub="Automatyczne rozliczenie gotówki kasy o 23:59 (czas banku, Europe/Warsaw). Jeden transfer na sklep i dzień.">
        Rozliczenia gotówki kasy
      </SectionTitle>
      <Card className="overflow-hidden">
        {cash.length === 0 ? (
          <div className="p-4 text-sm text-slate-500">Brak rozliczeń gotówki.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead><tr><th className="px-3 py-2">Dzień</th><th className="px-3 py-2 text-right">Wpływy</th><th className="px-3 py-2 text-right">Zwroty</th><th className="px-3 py-2 text-right">Kwota</th><th className="px-3 py-2">Status</th></tr></thead>
            <tbody>
              {cash.map((c) => (
                <tr key={c.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{c.day}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(c.cashIn)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(c.refunds)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(c.amount)}</td>
                  <td className="px-3 py-2"><Badge color={c.status === "settled" ? "green" : "red"}>{c.status === "settled" ? "Zaksięgowane" : "Wymaga uzgodnienia"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

export function OfferPanel({ ctx }: { ctx: BankCtx }) {
  const { state, run, busy } = ctx;
  const [kind, setKind] = useState<"deposit" | "loan">("deposit");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [months, setMonths] = useState("12");
  const [minAmount, setMinAmount] = useState("100,00");
  const [ratePercent, setRatePercent] = useState("5");
  const offers = [...(state.offers ?? [])].sort((a, b) => a.id.localeCompare(b.id) || b.version - a.version);

  return (
    <>
      <SectionTitle sub="Nowa wersja produktu obowiązuje nowe umowy. Aktywne lokaty i kredyty zachowują ustalone warunki.">
        Oferta produktów
      </SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Typ">
            <Select value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as "deposit" | "loan")}>
              <option value="deposit">Lokata</option>
              <option value="loan">Kredyt</option>
            </Select>
          </Field>
          <Field label="Identyfikator (puste = nowy produkt)"><Input value={id} disabled={busy} onChange={(e) => setId(e.target.value)} placeholder="np. dep_12m" /></Field>
          <Field label="Nazwa"><Input value={name} disabled={busy} onChange={(e) => setName(e.target.value)} placeholder="np. Lokata letnia" /></Field>
          <Field label="Okres (miesiące)"><Input value={months} disabled={busy} onChange={(e) => setMonths(e.target.value)} inputMode="numeric" /></Field>
          <Field label="Minimalna kwota (zł)"><Input value={minAmount} disabled={busy} onChange={(e) => setMinAmount(e.target.value)} inputMode="decimal" /></Field>
          <Field label="Oprocentowanie (%)"><Input value={ratePercent} disabled={busy} onChange={(e) => setRatePercent(e.target.value)} inputMode="decimal" /></Field>
        </div>
        <Btn
          disabled={busy || name.trim().length < 2}
          onClick={() =>
            void run(() =>
              command("saveOffer", {
                id: id.trim() || undefined,
                kind,
                name,
                months: Number(months),
                minAmount: parsePln(minAmount) ?? 0,
                ratePercent: Number(ratePercent.replace(",", ".")),
                activate: true,
              }),
            )
          }
        >
          Zapisz i aktywuj wersję
        </Btn>
      </Card>
      <Card className="overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead><tr><th className="px-3 py-2">Produkt</th><th className="px-3 py-2">Typ</th><th className="px-3 py-2 text-right">Okres</th><th className="px-3 py-2 text-right">Min. kwota</th><th className="px-3 py-2 text-right">Oprocentowanie</th><th className="px-3 py-2">Wersja / status</th><th /></tr></thead>
          <tbody>
            {offers.map((o) => (
              <tr key={o.id + ":" + o.version} className="border-t border-slate-100">
                <td className="px-3 py-2">{o.name}</td>
                <td className="px-3 py-2">{o.kind === "deposit" ? "Lokata" : "Kredyt"}</td>
                <td className="px-3 py-2 text-right">{o.months} mies.</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmtPln(o.minAmount)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{o.ratePercent}%</td>
                <td className="px-3 py-2">v{o.version} · <Badge color={o.status === "active" ? "green" : "slate"}>{o.status === "active" ? "Aktywna" : "Wycofana"}</Badge></td>
                <td className="px-3 py-2">
                  {o.status === "active" ? (
                    <Btn variant="secondary" disabled={busy} onClick={() => void run(() => command("withdrawOffer", { id: o.id }))}>Wycofaj</Btn>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

/* ---------- UP-16 Dashboard ---------- */
export function DashboardPanel({ ctx }: { ctx: BankCtx }) {
  useEffect(() => { audit(ctx.state, { actorId: ctx.actor.id, actorRole: ctx.actor.role, action: "report_access", target: "dashboard", result: "ok" }); }, [ctx.state, ctx.actor.id, ctx.actor.role]);
  const d = bankDashboard(ctx.state, ctx.now);
  const items: [string, number, string][] = [
    ["Klienci", d.clients, "Liczba klientów zarejestrowanych w banku."],
    ["Rachunki", d.accounts, "Liczba aktywnych rachunków (osobistych, firmowych, oszczędnościowych)."],
    ["Gotówka sejf", d.cash.vault, "Fizyczna gotówka w sejfie (PLN, symulacja)."],
    ["Gotówka oddział", d.cash.branch, "Fizyczna gotówka w kasie oddziału (PLN, symulacja)."],
    ["Gotówka ATM", d.cash.atm, "Fizyczna gotówka w bankomatach (PLN, symulacja)."],
    ["Saldo sklepu", d.storeBalance, "Saldo konta firmowego sklepu (zobowiązanie banku)."],
    ["Saldo banku (operacyjne)", d.bankOperatingBalance, "Saldo rachunku operacyjnego banku (aktywa banku)."],
    ["Lokaty", d.depositsValue, "Kapitał aktywnych lokat klientów."],
    ["Kredyty", d.loansValue, "Pozostały kapitał zatwierdzonych kredytów (aktywa banku)."],
    ["Zaległe raty", d.overdueValue, "Suma kwot zaległych rat kredytowych."],
    ["Prowizje kartowe", d.cardFeeIncome, "Prowizje netto z transakcji kartowych (po korektach zwrotów)."],
    ["Sprzedaże kart", d.cardSalesCount, "Liczba zaksięgowanych sprzedaży kartowych."],
    ["Otwarte zgłoszenia", d.ticketsOpen, "Zgłoszenia obsługi w statusie innym niż rozwiązany/anulowany."],
    ["Otwarte reklamacje", d.complaintsOpen, "Reklamacje w toku (przed decyzją)."],
  ];
  return (
    <>
      <SectionTitle sub={`Stan na ${fmtDateTime(d.asOf)} (czas banku). Wyraźne rozróżnienie aktywów, zobowiązań, przepływów i wyniku.`}>Dashboard finansowy banku</SectionTitle>
      <div className="no-print mb-3 flex gap-2">
        <Btn variant="secondary" size="sm" onClick={() => {
          const payload = { asOf: d.asOf, metrics: Object.fromEntries(items.map(([l, v]) => [l, v])) };
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = `dashboard-${d.asOf}.json`; a.click();
          URL.revokeObjectURL(url);
        }}>Eksportuj podsumowanie (JSON)</Btn>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([label, value, def]) => (
          <Card key={String(label)} className="p-4">
            <div className="text-xs font-semibold text-slate-500">{label}</div>
            <div className="text-xl font-extrabold text-slate-900 tabular-nums">{fmtPln(Number(value))}</div>
            <div className="mt-1 text-[11px] text-slate-400">{def}</div>
          </Card>
        ))}
      </div>
    </>
  );
}

/* ---------- UP-18 saldo firmy ---------- */
export function CompanyBalancePanel({ ctx }: { ctx: BankCtx }) {
  let b: ReturnType<typeof companyBalance> | null = null;
  let err = "";
  try { b = companyBalance(ctx.state); } catch (e) { err = (e as Error).message; }
  return (
    <>
      <SectionTitle sub="Dostępne saldo konta firmowego sklepu (PLN) przed zleceniem i po zakończeniu, z czasem bankowym.">Saldo firmy</SectionTitle>
      <Card className="p-5">
        {err ? (
          <div className="text-sm text-red-700">{err}</div>
        ) : b ? (
          <>
            <div className="text-3xl font-extrabold text-slate-900">{fmtPln(b.balance)}</div>
            <div className="mt-1 text-xs text-slate-500">Stan na: {fmtDateTime(b.asOf)} (czas banku)</div>
          </>
        ) : null}
      </Card>
    </>
  );
}

/* ---------- UP-03 Wyciąg ---------- */
export function StatementPanel({ ctx }: { ctx: BankCtx }) {
  useEffect(() => { audit(ctx.state, { actorId: ctx.actor.id, actorRole: ctx.actor.role, action: "report_access", target: "statement", result: "ok" }); }, [ctx.state, ctx.actor.id, ctx.actor.role]);
  const [accountId, setAccountId] = useState(ctx.activeAccountId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [stmt, setStmt] = useState<ReturnType<typeof accountStatement> | null>(null);
  const [selectedTx, setSelectedTx] = useState<string>("");
  const acc = ctx.state.accounts.find((a) => a.id === accountId);
  const tx = stmt?.entries.find((e) => e.id === selectedTx) ?? null;
  return (
    <>
      <SectionTitle sub="Wyciąg z wybranego rachunku za zakres dat. Drukuj przez przeglądarkę (A4). Oznaczenie: Symulacja edukacyjna — dokument niefinansowy.">
        Wyciąg i potwierdzenia
      </SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Rachunek">
            <Select value={accountId} disabled={ctx.busy} onChange={(e) => setAccountId(e.target.value)}>
              {ctx.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
          <Field label="Od (RRRR-MM-DD)"><Input value={from} disabled={ctx.busy} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Do (RRRR-MM-DD)"><Input value={to} disabled={ctx.busy} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <Btn disabled={ctx.busy || !from || !to} onClick={() => { try { setStmt(accountStatement(ctx.state, { accountId, from, to })); setSelectedTx(""); } catch (e) { alert((e as Error).message); } }}>Pokaż wyciąg</Btn>
        {stmt ? (
          <div className="print-area space-y-3 text-sm">
            <div className="text-center">
              <div className="text-lg font-extrabold">Wyciąg z rachunku</div>
              <div className="text-xs text-slate-500">BankSawrk — symulacja edukacyjna</div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="font-semibold">Rachunek:</span> {acc?.name} · {acc?.number}</div>
              <div><span className="font-semibold">Waluta:</span> {stmt.currency}</div>
              <div><span className="font-semibold">Okres:</span> {from} – {to}</div>
              <div><span className="font-semibold">Saldo otwarcia:</span> {fmtPln(stmt.opening)}</div>
              <div><span className="font-semibold">Wpływy:</span> {fmtPln(stmt.inflow)}</div>
              <div><span className="font-semibold">Wydatki:</span> {fmtPln(stmt.outflow)}</div>
              <div className="col-span-2"><span className="font-semibold">Saldo zamknięcia:</span> {fmtPln(stmt.closing)}</div>
            </div>
            <div className="text-xs italic text-slate-500">Symulacja edukacyjna — dokument niefinansowy</div>
            <table className="w-full text-left text-xs">
              <thead><tr><th className="border-b px-1 py-1">Data</th><th className="border-b px-1 py-1">Typ</th><th className="border-b px-1 py-1">Tytuł</th><th className="border-b px-1 py-1 text-right">Kwota</th><th className="border-b px-1 py-1">ID</th></tr></thead>
              <tbody>
                {stmt.entries.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100">
                    <td className="px-1 py-1">{fmtDateTime(e.createdAt)}</td>
                    <td className="px-1 py-1">{e.type}</td>
                    <td className="px-1 py-1">{e.title}</td>
                    <td className="px-1 py-1 text-right tabular-nums">{fmtPln(e.amount)}</td>
                    <td className="px-1 py-1 font-mono text-[10px]">{e.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="no-print flex flex-wrap items-center gap-2">
              <Btn variant="secondary" onClick={() => window.print()}>Drukuj / PDF (A4)</Btn>
              <Select value={selectedTx} onChange={(e) => setSelectedTx(e.target.value)}>
                <option value="">Wybierz transakcję → potwierdzenie</option>
                {stmt.entries.map((e) => <option key={e.id} value={e.id}>{e.id} · {fmtPln(e.amount)}</option>)}
              </Select>
            </div>
            {tx ? (
              <div className="print-area mt-3 rounded-xl border border-slate-200 p-4 text-xs">
                <div className="text-center text-sm font-extrabold">Potwierdzenie transakcji</div>
                <div className="mt-2 grid grid-cols-2 gap-1">
                  <div><span className="font-semibold">ID:</span> {tx.id}</div>
                  <div><span className="font-semibold">Status:</span> {tx.status === "done" ? "zaksięgowana" : "odrzucona (brak wykonania)"}</div>
                  <div><span className="font-semibold">Data:</span> {fmtDateTime(tx.createdAt)}</div>
                  <div><span className="font-semibold">Kwota:</span> {fmtPln(tx.amount)} {stmt.currency}</div>
                  <div><span className="font-semibold">Typ:</span> {tx.type}</div>
                  <div><span className="font-semibold">Tytuł:</span> {tx.title}</div>
                </div>
                <div className="mt-2 text-xs italic text-slate-500">Symulacja edukacyjna — dokument niefinansowy</div>
                <div className="no-print mt-2"><Btn size="sm" variant="secondary" onClick={() => window.print()}>Drukuj potwierdzenie</Btn></div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>
    </>
  );
}

/* ---------- UP-04 Analiza wydatków ---------- */
export function SpendPanel({ ctx }: { ctx: BankCtx }) {
  const [month, setMonth] = useState(ctx.now.toISOString().slice(0, 7));
  const [compareMonth, setCompareMonth] = useState("");
  const [currency, setCurrency] = useState("PLN");
  const [categoryTx, setCategoryTx] = useState("");
  const [newCat, setNewCat] = useState("zakupy");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetCategory, setBudgetCategory] = useState("zakupy");
  const client = ctx.actor.type === "client" ? ctx.state.clients.find((c) => c.id === ctx.actor.id) : undefined;
  const analysis = client ? spendAnalysis(ctx.state, { clientId: client.id, month, currency }) : null;
  const compare = client && compareMonth ? spendAnalysis(ctx.state, { clientId: client.id, month: compareMonth, currency }) : null;
  const max = analysis ? Math.max(1, ...Object.values(analysis.byCategory)) : 1;
  return (
    <>
      <SectionTitle sub="Wydatki wg kategorii, budżet i zmiana kategorii własnych transakcji (metadane, bez zmiany księgowania).">Analiza wydatków</SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Miesiąc (RRRR-MM)"><Input value={month} disabled={ctx.busy} onChange={(e) => setMonth(e.target.value)} /></Field>
          <Field label="Porównaj z (RRRR-MM)"><Input value={compareMonth} disabled={ctx.busy} onChange={(e) => setCompareMonth(e.target.value)} placeholder="opcjonalnie" /></Field>
          <Field label="Waluta"><Select value={currency} disabled={ctx.busy} onChange={(e) => setCurrency(e.target.value)}><option>PLN</option><option>EUR</option><option>USD</option><option>GBP</option></Select></Field>
        </div>
        {analysis ? (
          <>
            <div className="text-sm font-bold">Łączne wydatki: {fmtPln(analysis.totalOut)}</div>
            <div className="space-y-2">
              {Object.entries(analysis.byCategory).map(([cat, amt]) => (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="font-semibold">{cat}</span><span>{fmtPln(amt)}</span></div>
                  <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-red-500" style={{ width: `${(amt / max) * 100}%` }} /></div>
                </div>
              ))}
            </div>
            {analysis.budgets.length > 0 ? (
              <div className="mt-3 space-y-1 text-xs">
                {analysis.budgets.map((b) => (
                  <div key={b.category} className="flex justify-between"><span>{b.category}</span><span className={b.spent > b.planned ? "font-bold text-red-700" : ""}>{fmtPln(b.spent)} / {fmtPln(b.planned)}{b.spent > b.planned ? " · przekroczono" : ""}</span></div>
                ))}
              </div>
            ) : null}
            {compare ? (
              <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs">
                <div className="font-bold">Porównanie z {compareMonth}: wydatki {fmtPln(compare.totalOut)} (bieżący miesiąc {fmtPln(analysis.totalOut)})</div>
              </div>
            ) : null}
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <Field label="Budżet — kategoria"><Select value={budgetCategory} disabled={ctx.busy} onChange={(e) => setBudgetCategory(e.target.value)}>{["zakupy","transport","rachunki","rozrywka","przelewy","inne"].map((c)=><option key={c}>{c}</option>)}</Select></Field>
              <Field label="Kwota budżetu (zł)"><Input value={budgetAmount} disabled={ctx.busy} onChange={(e) => setBudgetAmount(e.target.value)} placeholder="np. 500,00" /></Field>
              <div className="flex items-end"><Btn disabled={ctx.busy || !client} onClick={() => { const a = parsePln(budgetAmount); if (a === null) return; void ctx.run(() => command("setBudget", { clientId: ctx.actor.id, category: budgetCategory, currency, amount: a })); setBudgetAmount(""); }}>Zapisz budżet</Btn></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="ID transakcji"><Input value={categoryTx} disabled={ctx.busy} onChange={(e) => setCategoryTx(e.target.value)} /></Field>
              <Field label="Nowa kategoria"><Select value={newCat} disabled={ctx.busy} onChange={(e) => setNewCat(e.target.value)}>{["zakupy","transport","rachunki","rozrywka","przelewy","inne"].map((c)=><option key={c}>{c}</option>)}</Select></Field>
              <div className="flex items-end"><Btn disabled={ctx.busy || !categoryTx} onClick={() => void ctx.run(() => command("setTxCategory", { txId: categoryTx, category: newCat }))}>Zmień kategorię</Btn></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Budżet kategoria"><Input value={newCat} disabled={ctx.busy} onChange={(e) => setNewCat(e.target.value)} /></Field>
              <Field label="Kwota budżetu (zł)"><Input value="" disabled={ctx.busy} onChange={() => {}} placeholder="np. 500,00" /></Field>
            </div>
          </>
        ) : <div className="text-sm text-slate-500">Wybierz klienta.</div>}
      </Card>
    </>
  );
}

/* ---------- UP-05 Odbiorcy i QR ---------- */
export function RecipientsPanel({ ctx }: { ctx: BankCtx }) {
  const client = ctx.actor.type === "client" ? ctx.state.clients.find((c) => c.id === ctx.actor.id) : undefined;
  const list = (ctx.state.recipients ?? []).filter((r) => r.clientId === ctx.actor.id);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Recipient | null>(null);
  const [editing, setEditing] = useState<Recipient | null>(null);
  const [qrInput, setQrInput] = useState("");
  const [qrPreview, setQrPreview] = useState<ReturnType<typeof parseQrPayload> | null>(null);
  const [qrError, setQrError] = useState("");

  function resetForm() {
    setName(""); setNumber(""); setAmount(""); setTitle("");
  }

  function startEdit(r: Recipient) {
    setEditing(r);
    setName(r.name);
    setNumber(r.accountNumber);
    setAmount(r.templateAmount != null ? String(r.templateAmount / 100) : "");
    setTitle(r.templateTitle);
  }

  return (
    <>
      <SectionTitle sub="Zapisani odbiorcy, szablony przelewu i QR (skan tylko przygotowuje podgląd; użytkownik potwierdza).">Odbiorcy i QR</SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="font-bold">{editing ? "Edytuj odbiorcę" : "Dodaj odbiorcę"}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nazwa"><Input value={name} disabled={ctx.busy} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Numer rachunku"><Input value={number} disabled={ctx.busy} onChange={(e) => setNumber(e.target.value)} /></Field>
          <Field label="Domyślna kwota (zł)"><Input value={amount} disabled={ctx.busy} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Domyślny tytuł"><Input value={title} disabled={ctx.busy} onChange={(e) => setTitle(e.target.value)} /></Field>
        </div>
        <div className="flex gap-2">
          <Btn
            disabled={ctx.busy || name.trim().length < 2 || number.trim().length < 5}
            onClick={() => {
              const a = parsePln(amount);
              void ctx.run(() => {
                if (editing) {
                  return command("updateRecipient", { clientId: ctx.actor.id, recipientId: editing.id, name, accountNumber: number, templateAmount: a ?? undefined, templateTitle: title });
                }
                return command("saveRecipient", { clientId: ctx.actor.id, name, accountNumber: number, templateAmount: a ?? undefined, templateTitle: title, favorite: false });
              });
              setEditing(null);
              resetForm();
            }}
          >
            {editing ? "Zapisz zmiany" : "Zapisz odbiorcę"}
          </Btn>
          {editing ? <Btn variant="secondary" disabled={ctx.busy} onClick={() => { setEditing(null); resetForm(); }}>Anuluj</Btn> : null}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <div className="font-bold">Skan QR (wklej odczytany kod)</div>
        <Field label="Kod QR (tekst)">
          <Input value={qrInput} disabled={ctx.busy} onChange={(e) => { setQrInput(e.target.value); setQrError(""); setQrPreview(null); }} placeholder="BANKSIM1|..." />
        </Field>
        <div className="flex gap-2">
          <Btn
            variant="secondary"
            disabled={ctx.busy || qrInput.trim().length === 0}
            onClick={() => {
              try {
                setQrPreview(parseQrPayload(qrInput));
                setQrError("");
              } catch (e) {
                setQrPreview(null);
                setQrError((e as Error).message);
              }
            }}
          >
            Sprawdź kod
          </Btn>
        </div>
        {qrError ? <div className="text-sm text-red-700">{qrError}</div> : null}
        {qrPreview ? (
          <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-1">
            <div className="font-bold">Podgląd przelewu (potwierdź świadomie)</div>
            <div>Numer rachunku: <span className="font-mono">{qrPreview.accountNumber}</span></div>
            <div>Waluta: {qrPreview.currency}</div>
            <div>Kwota: {qrPreview.amount != null ? (qrPreview.amount / 100).toFixed(2) : "brak (uzupełnij)"}</div>
            <div>Tytuł: {qrPreview.title || "brak"}</div>
            <div className="text-xs text-slate-500">Skan nie jest autoryzacją. Użytkownik potwierdza przelew ręcznie.</div>
            <Btn
              size="sm"
              disabled={ctx.busy}
              onClick={() => {
                void ctx.run(() => command("saveRecipient", {
                  clientId: ctx.actor.id,
                  name: "Z QR",
                  accountNumber: qrPreview.accountNumber,
                  currency: qrPreview.currency,
                  templateAmount: qrPreview.amount ?? undefined,
                  templateTitle: qrPreview.title,
                  favorite: false,
                }));
                setQrInput(""); setQrPreview(null);
              }}
            >
              Zapisz jako odbiorcę
            </Btn>
          </div>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak odbiorców.</div> : (
          <ul className="divide-y divide-slate-100">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <div className="font-bold">{r.favorite ? "★ " : ""}{r.name}</div>
                  <div className="font-mono text-xs text-slate-500">{r.accountNumber} · {r.currency}</div>
                  {r.templateAmount != null ? <div className="text-xs text-slate-500">Kwota: {(r.templateAmount / 100).toFixed(2)} · {r.templateTitle}</div> : null}
                </div>
                <div className="flex gap-2">
                  <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => setSelected(r)}>QR</Btn>
                  <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => startEdit(r)}>Edytuj</Btn>
                  <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("toggleRecipientFavorite", { clientId: ctx.actor.id, recipientId: r.id }))}>Ulubiony</Btn>
                  <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("deleteRecipient", { clientId: ctx.actor.id, recipientId: r.id }))}>Usuń</Btn>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {selected ? (
        <Card className="p-5 text-sm">
          <div className="font-bold">QR (payload)</div>
          <div className="mt-2 break-all font-mono text-xs">{qrPayload(selected, selected.templateAmount ?? undefined, selected.templateTitle)}</div>
          <div className="mt-2 text-xs text-slate-500">Zeskanuj kod, aby przygotować podgląd przelewu; potwierdzenie wymaga świadomej akcji.</div>
          <Btn variant="secondary" onClick={() => setSelected(null)}>Zamknij</Btn>
        </Card>
      ) : null}
    </>
  );
}
/* ---------- UP-06 Powiadomienia ---------- */
export function NotificationsPanel({ ctx }: { ctx: BankCtx }) {
  const list = (ctx.state.notifications ?? []).filter((n) => n.clientId === ctx.actor.id);
  const unread = list.filter((n) => !n.read).length;
  return (
    <>
      <SectionTitle sub={`Nieprzeczytane: ${unread}.`}>Centrum powiadomień</SectionTitle>
      <Card className="space-y-2 p-3">
        <div className="flex gap-2"><Btn disabled={ctx.busy || unread === 0} onClick={() => void ctx.run(() => command("markAllNotificationsRead", {} as any))}>Oznacz wszystkie</Btn></div>
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak powiadomień.</div> : (
          <ul className="divide-y divide-slate-100">
            {list.map((n) => (
              <li key={n.id} className="flex items-start justify-between gap-2 px-2 py-2 text-sm">
                <div>
                  <div className={cx("font-bold", !n.read && "text-red-700")}>{!n.read ? "Nowe · " : ""}{n.title}</div>
                  <div className="text-xs text-slate-500">{n.body} · {fmtDateTime(n.createdAt)}</div>
                </div>
                {!n.read ? <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("markNotificationRead", { clientId: ctx.actor.id, id: n.id }))}>Przeczytane</Btn> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ---------- UP-07 Limity kart ---------- */
export function CardLimitsPanel({ ctx }: { ctx: BankCtx }) {
  const cards = ctx.state.cards.filter((c) => ctx.accounts.some((a) => a.id === c.accountId));
  const [cardId, setCardId] = useState(cards[0]?.id ?? "");
  const card = cards.find((c) => c.id === cardId);
  const [frozen, setFrozen] = useState(Boolean(card?.frozen));
  const [online, setOnline] = useState(card?.onlineEnabled !== false);
  const [foreign, setForeign] = useState(card?.foreignEnabled !== false);
  const [atm, setAtm] = useState(card?.atmEnabled !== false);
  const [single, setSingle] = useState(String((card?.limitSingle ?? 0) / 100));
  const [daily, setDaily] = useState(String((card?.limitDaily ?? 0) / 100));
  const [atmSingle, setAtmSingle] = useState(String(((card?.atmLimitSingle ?? card?.limitSingle ?? 0)) / 100));
  const [atmDaily, setAtmDaily] = useState(String(((card?.atmLimitDaily ?? card?.limitDaily ?? 0)) / 100));
  // sync when card changes
  if (card && cardId !== card.id) { /* noop */ }
  return (
    <>
      <SectionTitle sub="Osobne limity POS/online/ATM, zamrożenie tymczasowe, blokada administracyjna.">Limity i ustawienia karty</SectionTitle>
      <Card className="space-y-3 p-5">
        <Field label="Karta"><Select value={cardId} disabled={ctx.busy} onChange={(e) => setCardId(e.target.value)}>{cards.map((c) => <option key={c.id} value={c.id}>{c.number}</option>)}</Select></Field>
        {card ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Limit pojedynczy POS (zł)"><Input value={single} disabled={ctx.busy} onChange={(e) => setSingle(e.target.value)} /></Field>
              <Field label="Limit dzienny POS (zł)"><Input value={daily} disabled={ctx.busy} onChange={(e) => setDaily(e.target.value)} /></Field>
              <Field label="Limit pojedynczy ATM (zł)"><Input value={atmSingle} disabled={ctx.busy} onChange={(e) => setAtmSingle(e.target.value)} /></Field>
              <Field label="Limit dzienny ATM (zł)"><Input value={atmDaily} disabled={ctx.busy} onChange={(e) => setAtmDaily(e.target.value)} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={frozen} onChange={(e) => setFrozen(e.target.checked)} /> Tymczasowo zamrożona</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} /> Płatności internetowe</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={foreign} onChange={(e) => setForeign(e.target.checked)} /> Płatności zagraniczne</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={atm} onChange={(e) => setAtm(e.target.checked)} /> Wypłaty w bankomacie</label>
            <Btn disabled={ctx.busy} onClick={() => void ctx.run(() => { command("setCardLimits", { cardId, limitSingle: Math.round((Number(single) || 0) * 100), limitDaily: Math.round((Number(daily) || 0) * 100) }); return command("setCardControls", { cardId, frozen, onlineEnabled: online, foreignEnabled: foreign, atmEnabled: atm, atmLimitSingle: Math.round((Number(atmSingle) || 0) * 100), atmLimitDaily: Math.round((Number(atmDaily) || 0) * 100) }); })}>Zapisz</Btn>
            <div className="text-xs text-slate-500">Karta aktywna administracyjnie: {card.active ? "tak" : "nie (zablokowana przez bank)"}. Zamrożenie klienta nie odblokowuje karty zablokowanej administracyjnie.</div>
          </>
        ) : null}
      </Card>
    </>
  );
}

/* ---------- UP-09 Reklamacje ---------- */
export function ComplaintsPanel({ ctx }: { ctx: BankCtx }) {
  const client = ctx.actor.type === "client" ? ctx.state.clients.find((c) => c.id === ctx.actor.id) : undefined;
  const isStaff = ctx.actor.role === "teller" || ctx.actor.role === "manager" || ctx.actor.role === "admin";
  const list = isStaff ? (ctx.state.complaints ?? []) : (ctx.state.complaints ?? []).filter((c) => c.clientId === ctx.actor.id);
  const [txId, setTxId] = useState("");
  const [category, setCategory] = useState("niezgodność");
  const [desc, setDesc] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [refund, setRefund] = useState("");
  return (
    <>
      <SectionTitle sub="Zgłoszenie własnej transakcji, analiza, decyzja menedżera, skorelowany zwrot.">Reklamacje</SectionTitle>
      {client ? (
        <Card className="space-y-3 p-5">
          <div className="font-bold">Złóż reklamację</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="ID transakcji"><Input value={txId} disabled={ctx.busy} onChange={(e) => setTxId(e.target.value)} /></Field>
            <Field label="Kategoria"><Select value={category} disabled={ctx.busy} onChange={(e) => setCategory(e.target.value)}><option>niezgodność</option><option>zwrot nieotrzymany</option><option>inna</option></Select></Field>
          </div>
          <Field label="Opis"><Input value={desc} disabled={ctx.busy} onChange={(e) => setDesc(e.target.value)} /></Field>
          <Btn disabled={ctx.busy || desc.trim().length < 5} onClick={() => void ctx.run(() => command("submitComplaint", { clientId: ctx.actor.id, txId, category, description: desc }))}>Zgłoś</Btn>
        </Card>
      ) : null}
      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak reklamacji.</div> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {list.map((c) => (
              <li key={c.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold">{c.id} · {c.category} · {c.status}{c.refundExecution && c.refundExecution !== "none" ? ` · zwrot: ${c.refundExecution}` : ""}</div>
                <div className="text-xs text-slate-500">Zwrócono łącznie: {(c.refundedTotal / 100).toFixed(2)} zł{c.refundTxId ? ` · tx: ${c.refundTxId}` : ""}</div>
                  {isStaff ? <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => setSelectedId(c.id)}>Obsłuż</Btn> : null}
                </div>
                <div className="text-xs text-slate-500">{c.description}</div>
                {selectedId === c.id ? (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <div className="flex gap-2">
                      {c.status === "submitted" || c.status === "in_review" ? <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("assignComplaint", { complaintId: c.id, workerId: ctx.actor.id, note: "Przypisano" }))}>Przypisz</Btn> : null}
                      {c.status === "in_review" ? <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("recommendComplaint", { complaintId: c.id, workerId: ctx.actor.id, refundAmount: Number(refund) || 0, note: "Rekomendacja" }))}>Rekomenduj</Btn> : null}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field label="Kwota zwrotu (zł)"><Input value={refund} disabled={ctx.busy} onChange={(e) => setRefund(e.target.value)} /></Field>
                      <Field label="Uzasadnienie"><Input value={decisionReason} disabled={ctx.busy} onChange={(e) => setDecisionReason(e.target.value)} /></Field>
                    </div>
                    {c.status === "awaiting_decision" ? (
                      <div className="flex gap-2">
                        <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("decideComplaint", { complaintId: c.id, managerId: ctx.actor.id, approve: true, reason: decisionReason || "zaakceptowano", refundAmount: (parsePln(refund) ?? 0) }))}>Zaakceptuj</Btn>
                        <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("decideComplaint", { complaintId: c.id, managerId: ctx.actor.id, approve: false, reason: decisionReason || "odrzucono" }))}>Odrzuć</Btn>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ---------- UP-11 Bankomat ---------- */
export function AtmPanel({ ctx }: { ctx: BankCtx }) {
  const [cardNumber, setCardNumber] = useState("");
  const [barcode, setBarcode] = useState("");
  const [pin, setPin] = useState("");
  const [amount, setAmount] = useState("");
  const amt = parsePln(amount) ?? 0;
  function clear() { setCardNumber(""); setBarcode(""); setPin(""); setAmount(""); }
  return (
    <>
      <SectionTitle sub="Wirtualny bankomat: karta + PIN, wypłata/wpłata w PLN, stan gotówki urządzenia. Po zakończeniu sesja jest czyszczona.">Bankomat</SectionTitle>
      <Card className="space-y-3 p-5">
        <Field label="Numer karty"><Input value={cardNumber} disabled={ctx.busy} onChange={(e) => setCardNumber(e.target.value.replace(/\D/g, ""))} className="text-lg" inputMode="numeric" /></Field>
        <Field label="Kod kreskowy (alternatywa)"><Input value={barcode} disabled={ctx.busy} onChange={(e) => setBarcode(e.target.value.replace(/\D/g, ""))} className="text-lg" inputMode="numeric" /></Field>
        <Field label="PIN"><Input value={pin} disabled={ctx.busy} type="password" onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="text-lg tracking-widest" inputMode="numeric" /></Field>
        <Field label="Kwota (zł)"><Input value={amount} disabled={ctx.busy} onChange={(e) => setAmount(e.target.value)} className="text-lg" inputMode="decimal" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Btn size="lg" disabled={ctx.busy} onClick={() => void ctx.run(() => command("atmWithdraw", { cardNumber, barcode, pin, amount: amt })).then(clear)}>Wypłać</Btn>
          <Btn size="lg" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("atmDeposit", { cardNumber, barcode, pin, amount: amt })).then(clear)}>Wpłać</Btn>
        </div>
        <div className="text-xs text-slate-500">Gotówka w bankomacie: {fmtPln((ctx.state.cashPoints ?? []).find((p) => p.id === "cash_atm")?.balance ?? 0)}</div>
      </Card>
    </>
  );
}

/* ---------- UP-13 Zmiany kasjerskie ---------- */
export function ShiftsPanel({ ctx }: { ctx: BankCtx }) {
  const [opening, setOpening] = useState("0");
  const [counted, setCounted] = useState("0");
  const [closeNote, setCloseNote] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [moveFrom, setMoveFrom] = useState("cash_branch");
  const [moveTo, setMoveTo] = useState("cash_vault");
  const [moveAmount, setMoveAmount] = useState("");
  const mine = (ctx.state.tellerShifts ?? []).filter((s) => ctx.actor.role === "manager" || s.tellerId === ctx.actor.id);
  const points = ctx.state.cashPoints ?? [];
  return (
    <>
      <SectionTitle sub="Otwarcie/zamknięcie zmiany kasjera, różnica i zatwierdzenie.">Zmiany kasjerskie</SectionTitle>
      <Card className="space-y-3 p-5">
        <Field label="Saldo początkowe (zł)"><Input value={opening} disabled={ctx.busy} onChange={(e) => setOpening(e.target.value)} /></Field>
        <Btn disabled={ctx.busy} onClick={() => void ctx.run(() => command("openTellerShift", { tellerId: ctx.actor.id, tellerName: ctx.actor.name, openingBalance: Math.round((Number(opening) || 0) * 100) }))}>Otwórz zmianę</Btn>
      </Card>
      <Card className="overflow-hidden">
        {mine.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak zmian.</div> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {mine.map((s) => (
              <li key={s.id} className="px-4 py-3 space-y-2">
                <div className="font-bold">{s.id} · {s.status} · otwarcie {fmtPln(s.openingBalance)} · oczekiwane {fmtPln(s.expectedBalance)}</div>
                {s.status === "open" ? (
                  <div className="flex flex-wrap gap-2">
                    <Input value={counted} disabled={ctx.busy} onChange={(e) => setCounted(e.target.value)} placeholder="Policzona kwota" />
                    <Input value={closeNote} disabled={ctx.busy} onChange={(e) => setCloseNote(e.target.value)} placeholder="Uzasadnienie różnicy" />
                    <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("closeTellerShift", { shiftId: s.id, countedBalance: Math.round((Number(counted) || 0) * 100), note: closeNote }))}>Zamknij</Btn>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <div>Różnica: {fmtPln(s.difference)}</div>
                    {ctx.actor.role === "manager" ? <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("approveTellerShift", { shiftId: s.id, managerId: ctx.actor.id }))}>Zatwierdź</Btn> : null}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {ctx.actor.role === "manager" ? (
        <Card className="space-y-3 p-5">
          <div className="font-bold">Przeniesienie gotówki (sejf/oddział/bankomat)</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Z"><Select value={moveFrom} disabled={ctx.busy} onChange={(e) => setMoveFrom(e.target.value)}>{points.map((p) => <option key={p.id} value={p.id}>{p.name} · {fmtPln(p.balance)}</option>)}</Select></Field>
            <Field label="Do"><Select value={moveTo} disabled={ctx.busy} onChange={(e) => setMoveTo(e.target.value)}>{points.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="Kwota (zł)"><Input value={moveAmount} disabled={ctx.busy} onChange={(e) => setMoveAmount(e.target.value)} /></Field>
          </div>
          <Btn disabled={ctx.busy} onClick={() => { const a = parsePln(moveAmount); if (a === null) return; void ctx.run(() => command("moveBankCash", { fromId: moveFrom, toId: moveTo, amount: a })); setMoveAmount(""); }}>Przenieś</Btn>
        </Card>
      ) : null}
    </>
  );
}

/* ---------- UP-14 Zgłoszenia ---------- */
export function TicketsPanel({ ctx }: { ctx: BankCtx }) {
  const isStaff = ctx.actor.role === "teller" || ctx.actor.role === "manager" || ctx.actor.role === "admin";
  const base = isStaff ? (ctx.state.serviceTickets ?? []) : (ctx.state.serviceTickets ?? []).filter((t) => t.clientId === ctx.actor.id);
  const [statusFilter, setStatusFilter] = useState("all");
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [onlyDelayed, setOnlyDelayed] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("konto");
  const [ticketId, setTicketId] = useState("");
  const [status, setStatus] = useState("in_progress");
  const [note, setNote] = useState("");

  const now = ctx.now.getTime();
  const list = base.filter((t) => {
    if (statusFilter !== "all" && t.status !== statusFilter) return false;
    if (onlyUnassigned && t.assignedTo) return false;
    if (onlyDelayed) {
      const updated = Date.parse(t.updatedAt);
      if (now - updated < 24 * 3600 * 1000) return false;
    }
    return true;
  });

  return (
    <>
      <SectionTitle sub="Zgłoszenia obsługi z numerem, kategorią i statusem. Kolejka z filtrami.">Zgłoszenia</SectionTitle>
      {!isStaff ? (
        <Card className="space-y-3 p-5">
          <Field label="Temat"><Input value={subject} disabled={ctx.busy} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field label="Kategoria"><Input value={category} disabled={ctx.busy} onChange={(e) => setCategory(e.target.value)} /></Field>
          <Field label="Opis"><Input value={description} disabled={ctx.busy} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Btn disabled={ctx.busy || subject.trim().length < 3} onClick={() => void ctx.run(() => command("createServiceTicket", { clientId: ctx.actor.id, subject, description, category }))}>Utwórz zgłoszenie</Btn>
        </Card>
      ) : null}
      {isStaff ? (
        <Card className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Status">
              <Select value={statusFilter} disabled={ctx.busy} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">wszystkie</option>
                <option value="new">nowe</option>
                <option value="assigned">przypisane</option>
                <option value="in_progress">w toku</option>
                <option value="waiting">oczekuje</option>
                <option value="resolved">rozwiązane</option>
                <option value="cancelled">anulowane</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyUnassigned} onChange={(e) => setOnlyUnassigned(e.target.checked)} /> Tylko nieprzypisane</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyDelayed} onChange={(e) => setOnlyDelayed(e.target.checked)} /> Tylko opóźnione (&gt;24h)</label>
          </div>
        </Card>
      ) : null}
      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak zgłoszeń.</div> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {list.map((t) => (
              <li key={t.id} className="px-4 py-3 space-y-2">
                <div className="font-bold">#{t.number} · {t.subject} · {t.status}</div>
                <div className="text-xs text-slate-500">{t.description}</div>
                {t.history && t.history.length > 0 ? (
                  <div className="text-[11px] text-slate-400">Historia: {t.history.slice(0, 3).map((h) => `${h.status} (${new Date(h.at).toLocaleDateString("pl-PL")})`).join(" → ")}</div>
                ) : null}
                {isStaff ? (
                  <div className="flex flex-wrap gap-2">
                    <Input value={ticketId === t.id ? status : ""} placeholder="status" onChange={(e) => { setTicketId(t.id); setStatus(e.target.value); }} />
                    <Input placeholder="notatka" onChange={(e) => setNote(e.target.value)} />
                    <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("assignServiceTicket", { ticketId: t.id, staffId: ctx.actor.id, note }))}>Przejmij</Btn>
                    <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("updateServiceTicket", { ticketId: t.id, staffId: ctx.actor.id, status: status as any, note }))}>Zmień status</Btn>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
/* ---------- UP-15 Audyt ---------- */
export function AuditPanel({ ctx }: { ctx: BankCtx }) {
  useEffect(() => { audit(ctx.state, { actorId: ctx.actor.id, actorRole: ctx.actor.role, action: "report_access", target: "audit", result: "ok" }); }, [ctx.state, ctx.actor.id, ctx.actor.role]);
  const [actorFilter, setActorFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const list = (ctx.state.auditLog ?? []).filter((e) => {
    if (actorFilter && !e.actorId.includes(actorFilter) && !e.actorRole.includes(actorFilter)) return false;
    if (actionFilter && !e.action.toLowerCase().includes(actionFilter.toLowerCase())) return false;
    if (resultFilter && e.result !== resultFilter) return false;
    if (from && e.at < from) return false;
    if (to && e.at > to + "T23:59:59") return false;
    return true;
  });
  return (
    <>
      <SectionTitle sub="Dopisywany dziennik działań (tylko menedżer). Filtry: data, aktor, typ, wynik.">Audyt</SectionTitle>
      <Card className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Od (data)"><Input value={from} disabled={ctx.busy} onChange={(e) => setFrom(e.target.value)} placeholder="RRRR-MM-DD" /></Field>
          <Field label="Do (data)"><Input value={to} disabled={ctx.busy} onChange={(e) => setTo(e.target.value)} placeholder="RRRR-MM-DD" /></Field>
          <Field label="Aktor"><Input value={actorFilter} disabled={ctx.busy} onChange={(e) => setActorFilter(e.target.value)} placeholder="id/rola" /></Field>
          <Field label="Typ akcji"><Input value={actionFilter} disabled={ctx.busy} onChange={(e) => setActionFilter(e.target.value)} placeholder="np. transfer" /></Field>
          <Field label="Wynik"><Select value={resultFilter} disabled={ctx.busy} onChange={(e) => setResultFilter(e.target.value)}><option value="">wszystkie</option><option value="ok">ok</option><option value="rejected">rejected</option><option value="error">error</option></Select></Field>
        </div>
      </Card>
      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak wpisów.</div> : (
          <ul className="divide-y divide-slate-100 text-xs">
            {list.slice(0, 500).map((a) => (
              <li key={a.id} className="px-3 py-2">
                <div className="font-bold">{fmtDateTime(a.at)} · {a.actorRole} {a.actorId} · {a.action} · {a.result}</div>
                <div className="text-slate-500">cel: {a.target} {a.reason ? `· powód: ${a.reason}` : ""} {a.ref ? `· ref: ${a.ref}` : ""}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}


/* ---------- UP-15 Przeniesienie gotówki do banku ---------- */
export function BankCashPanel({ ctx }: { ctx: BankCtx }) {
  const points = ctx.state.cashPoints ?? [];
  const [from, setFrom] = useState(points[0]?.id ?? "cash_vault");
  const [amount, setAmount] = useState("");
  return (
    <Card className="space-y-3 p-5">
      <SectionTitle sub="Przeniesienie gotówki z sejfu, bankomatu, skarbca lub innej skrytki na główny rachunek banku (z niego idą kredyty i wypłaty).">
        Przenieś gotówkę do banku
      </SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Z (skrytka/sejf/bankomat)">
          <Select value={from} disabled={ctx.busy} onChange={(e) => setFrom(e.target.value)}>
            {points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {fmtPln(p.balance)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kwota (zł)">
          <Input value={amount} disabled={ctx.busy} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
      <Btn
        disabled={ctx.busy}
        onClick={() => {
          const a = parsePln(amount);
          if (a === null) return;
          void ctx.run(() => command("moveCashToBank", { fromId: from, amount: a, actorId: ctx.actor.id }));
          setAmount("");
        }}
      >
        Przenieś do banku
      </Btn>
    </Card>
  );
}

/* ---------- UP-16 Windykacja ---------- */
export function CollectionsPanel({ ctx }: { ctx: BankCtx }) {
  const loans = ctx.state.loans.filter((l) => l.status !== "paid" && l.status !== "forgiven");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const desc = [
    "Wersja A (łagodna): bank sam pobiera zaległe raty z konta klienta. Konta nie są blokowane. Gotówka i waluty zostają. Brak opłat.",
    "Wersja B (standardowa): bank pobiera zaległe raty, blokuje konto osobiste i firmowe klienta oraz jego karty. Gotówka z sejfu banku pokrywa brak. Opłata 2% od kwoty windykowanej.",
    "Wersja C (twarda): wymaga zatwierdzenia menedżera. Bank blokuje konta, karty, lokaty, waluty i pobiera wszystkie dostępne środki. Gotówka, waluty i lokaty są sprzedawane/pobierane. Opłata 4%.",
    "Tryb ugody: menedżer może umorzyć część długu po uzasadnieniu.",
    "Tryb skargi: klient może złożyć skargę, menedżer rozpatruje i może nałożyć karę.",
    "Windykacja działa automatycznie po terminie ostatniej raty, jeśli kredyt nie został spłacony.",
  ];
  return (
    <>
      <SectionTitle sub="Osobny panel windykacji. Akcje i opisy wszystkich trybów.">
        Windykacja
      </SectionTitle>
      <Card className="space-y-2 p-5 text-sm text-slate-600">
        {desc.map((d, i) => (
          <p key={i}>• {d}</p>
        ))}
      </Card>
      <div className="space-y-4">
        {loans.map((l) => {
          const client = ctx.state.clients.find((c) => c.id === l.clientId);
          return (
            <Card key={l.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-base font-extrabold text-slate-900">
                  {client?.name ?? "—"} · {l.kind} · {fmtCur(l.amount, l.currency)}
                </div>
                <Badge color={l.defaulted ? "red" : "amber"}>{l.defaulted ? "Po terminie" : l.status}</Badge>
              </div>
              <div className="text-xs text-slate-500">
                {l.months} mies. · {l.ratePercent}% · pozostało {fmtCur(l.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.total, 0), l.currency)}
              </div>
              <Input
                placeholder="Uzasadnienie"
                value={reasons[l.id] ?? ""}
                onChange={(e) => setReasons((r) => ({ ...r, [l.id]: e.target.value }))}
              />
              <div className="flex flex-wrap gap-2">
                {(["a", "b", "c"] as const).map((mode) => (
                  <Btn
                    key={mode}
                    size="sm"
                    variant="secondary"
                    disabled={ctx.busy}
                    onClick={() => {
                      const reason = reasons[l.id] ?? "";
                      if (mode === "c" && !window.confirm("Wymagane zatwierdzenie menedżera. Kontynuować?")) return;
                      void ctx.run(() =>
                        command("forecloseLoan", { loanId: l.id, mode, approved: mode === "c", reason }),
                      );
                    }}
                  >
                    Windykacja {mode.toUpperCase()}
                  </Btn>
                ))}
              </div>
            </Card>
          );
        })}
        {loans.length === 0 ? <Card className="p-5 text-sm text-slate-500">Brak kredytów do windykacji.</Card> : null}
      </div>
    </>
  );
}
