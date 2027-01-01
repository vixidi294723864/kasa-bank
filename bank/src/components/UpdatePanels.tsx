"use client";

import { useState } from "react";
import { command } from "@/lib/command";
import { activeTariff, fxQuote, fxTable, accountStatement, spendAnalysis, saveRecipient, deleteRecipient, toggleRecipientFavorite, qrPayload, setCardControls, atmWithdraw, atmDeposit, openTellerShift, closeTellerShift, createServiceTicket, assignServiceTicket, updateServiceTicket, submitComplaint, assignComplaint, recommendComplaint, decideComplaint, markNotificationRead, markAllNotificationsRead, bankDashboard, companyBalance, type Currency, type Recipient } from "@/lib/bank";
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
            Kursy kupna/sprzedaży na dziś ({fmtDate(now.toISOString())}):
            <table className="mt-2 w-full text-left text-sm">
              <thead><tr><th>Waluta</th><th className="text-right">Kupno</th><th className="text-right">Sprzedaż</th></tr></thead>
              <tbody>
                {fxTable(now).map((q) => (
                  <tr key={q.currency}><td>{q.currency}</td><td className="text-right">{q.buy.toFixed(4)}</td><td className="text-right">{q.sell.toFixed(4)}</td></tr>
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
              Kurs: {quote.rate.toFixed(4)} · opłata: {fmtCur(fee, toCur)} · otrzymasz: <b>{fmtCur(received, toCur)}</b>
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
        <div className="text-xs text-slate-500">Historia wersji: {tariffs.map((t) => `v${t.version} (${fmtDate(t.effectiveFrom)})`).join(", ")}</div>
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
  const d = bankDashboard(ctx.state, ctx.now);
  const items = [
    ["Klienci", d.clients], ["Rachunki", d.accounts], ["Gotówka sejf", d.cash.vault], ["Gotówka oddział", d.cash.branch], ["Gotówka ATM", d.cash.atm],
    ["Saldo sklepu", d.storeBalance], ["Saldo banku (operacyjne)", d.bankOperatingBalance], ["Lokaty", d.depositsValue], ["Kredyty", d.loansValue],
    ["Zaległe raty", d.overdueValue], ["Prowizje kartowe", d.cardFeeIncome], ["Sprzedaże kart", d.cardSalesCount], ["Otwarte zgłoszenia", d.ticketsOpen], ["Otwarte reklamacje", d.complaintsOpen],
  ];
  return (
    <>
      <SectionTitle sub={`Stan na ${fmtDateTime(d.asOf)} (czas banku).`}>Dashboard finansowy banku</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([label, value]) => (
          <Card key={String(label)} className="p-4">
            <div className="text-xs font-semibold text-slate-500">{label}</div>
            <div className="text-xl font-extrabold text-slate-900 tabular-nums">{fmtPln(Number(value))}</div>
          </Card>
        ))}
      </div>
    </>
  );
}

/* ---------- UP-18 saldo firmy ---------- */
export function CompanyBalancePanel({ ctx }: { ctx: BankCtx }) {
  const b = companyBalance(ctx.state);
  return (
    <>
      <SectionTitle sub="Dostępne saldo konta firmowego sklepu (PLN).">Saldo firmy</SectionTitle>
      <Card className="p-5">
        <div className="text-3xl font-extrabold text-slate-900">{fmtPln(b.balance)}</div>
        <div className="mt-1 text-xs text-slate-500">Aktualizacja: {fmtDateTime(b.asOf)}</div>
      </Card>
    </>
  );
}

/* ---------- UP-03 Wyciąg ---------- */
export function StatementPanel({ ctx }: { ctx: BankCtx }) {
  const [accountId, setAccountId] = useState(ctx.activeAccountId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [stmt, setStmt] = useState<ReturnType<typeof accountStatement> | null>(null);
  const acc = ctx.state.accounts.find((a) => a.id === accountId);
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
        <Btn disabled={ctx.busy || !from || !to} onClick={() => { try { setStmt(accountStatement(ctx.state, { accountId, from, to })); } catch (e) { alert((e as Error).message); } }}>Pokaż wyciąg</Btn>
        {stmt ? (
          <div className="print-area space-y-2 text-sm">
            <div className="font-bold">Rachunek: {acc?.name} · {acc?.number}</div>
            <div className="text-xs text-slate-500">Waluta: {stmt.currency} · saldo otwarcia: {fmtPln(stmt.opening)} · zamknięcia: {fmtPln(stmt.closing)} · wpływy: {fmtPln(stmt.inflow)} · wydatki: {fmtPln(stmt.outflow)}</div>
            <div className="text-xs italic text-slate-500">Symulacja edukacyjna — dokument niefinansowy</div>
            <table className="w-full text-left text-xs">
              <thead><tr><th>Data</th><th>Typ</th><th>Tytuł</th><th className="text-right">Kwota</th></tr></thead>
              <tbody>
                {stmt.entries.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100"><td>{fmtDateTime(e.createdAt)}</td><td>{e.type}</td><td>{e.title}</td><td className="text-right tabular-nums">{fmtPln(e.amount)}</td></tr>
                ))}
              </tbody>
            </table>
            <Btn variant="secondary" onClick={() => window.print()}>Drukuj / PDF</Btn>
          </div>
        ) : null}
      </Card>
    </>
  );
}

/* ---------- UP-04 Analiza wydatków ---------- */
export function SpendPanel({ ctx }: { ctx: BankCtx }) {
  const [month, setMonth] = useState(ctx.now.toISOString().slice(0, 7));
  const [currency, setCurrency] = useState("PLN");
  const [categoryTx, setCategoryTx] = useState("");
  const [newCat, setNewCat] = useState("zakupy");
  const client = ctx.actor.type === "client" ? ctx.state.clients.find((c) => c.id === ctx.actor.id) : undefined;
  const analysis = client ? spendAnalysis(ctx.state, { clientId: client.id, month, currency }) : null;
  const max = analysis ? Math.max(1, ...Object.values(analysis.byCategory)) : 1;
  return (
    <>
      <SectionTitle sub="Wydatki wg kategorii, budżet i zmiana kategorii własnych transakcji (metadane, bez zmiany księgowania).">Analiza wydatków</SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Miesiąc (RRRR-MM)"><Input value={month} disabled={ctx.busy} onChange={(e) => setMonth(e.target.value)} /></Field>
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
                  <div key={b.category} className="flex justify-between"><span>{b.category}</span><span>{fmtPln(b.spent)} / {fmtPln(b.planned)}</span></div>
                ))}
              </div>
            ) : null}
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
  return (
    <>
      <SectionTitle sub="Zapisani odbiorcy, szablony przelewu i QR (skan tylko przygotowuje podgląd; użytkownik potwierdza).">Odbiorcy i QR</SectionTitle>
      <Card className="space-y-3 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nazwa"><Input value={name} disabled={ctx.busy} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Numer rachunku"><Input value={number} disabled={ctx.busy} onChange={(e) => setNumber(e.target.value)} /></Field>
          <Field label="Domyślna kwota (zł)"><Input value={amount} disabled={ctx.busy} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Domyślny tytuł"><Input value={title} disabled={ctx.busy} onChange={(e) => setTitle(e.target.value)} /></Field>
        </div>
        <Btn disabled={ctx.busy || name.trim().length < 2 || number.trim().length < 5} onClick={() => void ctx.run(() => { const a = parsePln(amount); return command("saveRecipient", { clientId: ctx.actor.id, name, accountNumber: number, templateAmount: a ?? undefined, templateTitle: title, favorite: false }); })}>Zapisz odbiorcę</Btn>
      </Card>
      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak odbiorców.</div> : (
          <ul className="divide-y divide-slate-100">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div>
                  <div className="font-bold">{r.favorite ? "★ " : ""}{r.name}</div>
                  <div className="font-mono text-xs text-slate-500">{r.accountNumber} · {r.currency}</div>
                </div>
                <div className="flex gap-2">
                  <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => setSelected(r)}>QR</Btn>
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
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={atm} onChange={(e) => setAtm(e.target.checked)} /> Wypłaty w bankomacie</label>
            <Btn disabled={ctx.busy} onClick={() => void ctx.run(() => { command("setCardLimits", { cardId, limitSingle: Math.round((Number(single) || 0) * 100), limitDaily: Math.round((Number(daily) || 0) * 100) }); return command("setCardControls", { cardId, frozen, onlineEnabled: online, atmEnabled: atm, atmLimitSingle: Math.round((Number(atmSingle) || 0) * 100), atmLimitDaily: Math.round((Number(atmDaily) || 0) * 100) }); })}>Zapisz</Btn>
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
                  <div className="font-bold">{c.id} · {c.category} · {c.status}</div>
                  {isStaff ? <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => setSelectedId(c.id)}>Obsłuż</Btn> : null}
                </div>
                <div className="text-xs text-slate-500">{c.description}</div>
                {selectedId === c.id ? (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <div className="flex gap-2">
                      <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("assignComplaint", { complaintId: c.id, workerId: ctx.actor.id, note: "Przypisano" }))}>Przypisz</Btn>
                      <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("recommendComplaint", { complaintId: c.id, workerId: ctx.actor.id, refundAmount: Number(refund) || 0, note: "Rekomendacja" }))}>Rekomenduj</Btn>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field label="Kwota zwrotu (zł)"><Input value={refund} disabled={ctx.busy} onChange={(e) => setRefund(e.target.value)} /></Field>
                      <Field label="Uzasadnienie"><Input value={decisionReason} disabled={ctx.busy} onChange={(e) => setDecisionReason(e.target.value)} /></Field>
                    </div>
                    <div className="flex gap-2">
                      <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("decideComplaint", { complaintId: c.id, managerId: ctx.actor.id, approve: true, reason: decisionReason || "zaakceptowano", refundAmount: (parsePln(refund) ?? 0) }))}>Zaakceptuj</Btn>
                      <Btn size="sm" variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("decideComplaint", { complaintId: c.id, managerId: ctx.actor.id, approve: false, reason: decisionReason || "odrzucono" }))}>Odrzuć</Btn>
                    </div>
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
  const [pin, setPin] = useState("");
  const [amount, setAmount] = useState("");
  const amt = parsePln(amount) ?? 0;
  return (
    <>
      <SectionTitle sub="Wirtualny bankomat: karta + PIN, wypłata/wpłata w PLN, stan gotówki urządzenia.">Bankomat</SectionTitle>
      <Card className="space-y-3 p-5">
        <Field label="Numer karty"><Input value={cardNumber} disabled={ctx.busy} onChange={(e) => setCardNumber(e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="PIN"><Input value={pin} disabled={ctx.busy} type="password" onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} /></Field>
        <Field label="Kwota (zł)"><Input value={amount} disabled={ctx.busy} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div className="flex gap-2">
          <Btn disabled={ctx.busy} onClick={() => void ctx.run(() => command("atmWithdraw", { cardNumber, pin, amount: amt }))}>Wypłać</Btn>
          <Btn variant="secondary" disabled={ctx.busy} onClick={() => void ctx.run(() => command("atmDeposit", { cardNumber, pin, amount: amt }))}>Wpłać</Btn>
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
  const [shiftId, setShiftId] = useState("");
  const mine = (ctx.state.tellerShifts ?? []).filter((s) => ctx.actor.role === "manager" || s.tellerId === ctx.actor.id);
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
                    <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("closeTellerShift", { shiftId: s.id, countedBalance: Math.round((Number(counted) || 0) * 100) }))}>Zamknij</Btn>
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
    </>
  );
}

/* ---------- UP-14 Zgłoszenia ---------- */
export function TicketsPanel({ ctx }: { ctx: BankCtx }) {
  const isStaff = ctx.actor.role === "teller" || ctx.actor.role === "manager" || ctx.actor.role === "admin";
  const list = isStaff ? (ctx.state.serviceTickets ?? []) : (ctx.state.serviceTickets ?? []).filter((t) => t.clientId === ctx.actor.id);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("konto");
  const [ticketId, setTicketId] = useState("");
  const [status, setStatus] = useState("in_progress");
  const [note, setNote] = useState("");
  return (
    <>
      <SectionTitle sub="Zgłoszenia obsługi z numerem, kategorią i statusem.">Zgłoszenia</SectionTitle>
      {!isStaff ? (
        <Card className="space-y-3 p-5">
          <Field label="Temat"><Input value={subject} disabled={ctx.busy} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field label="Kategoria"><Input value={category} disabled={ctx.busy} onChange={(e) => setCategory(e.target.value)} /></Field>
          <Field label="Opis"><Input value={description} disabled={ctx.busy} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Btn disabled={ctx.busy || subject.trim().length < 3} onClick={() => void ctx.run(() => command("createServiceTicket", { clientId: ctx.actor.id, subject, description, category }))}>Utwórz zgłoszenie</Btn>
        </Card>
      ) : null}
      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak zgłoszeń.</div> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {list.map((t) => (
              <li key={t.id} className="px-4 py-3 space-y-2">
                <div className="font-bold">#{t.number} · {t.subject} · {t.status}</div>
                <div className="text-xs text-slate-500">{t.description}</div>
                {isStaff ? (
                  <div className="flex flex-wrap gap-2">
                    <Input value={ticketId === t.id ? status : ""} placeholder="status" onChange={(e) => { setTicketId(t.id); setStatus(e.target.value); }} />
                    <Input placeholder="notatka" onChange={(e) => setNote(e.target.value)} />
                    <Btn size="sm" disabled={ctx.busy} onClick={() => void ctx.run(() => command("assignServiceTicket", { ticketId: t.id, staffId: ctx.actor.id, note }))}>Przypisz</Btn>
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
  const list = ctx.state.auditLog ?? [];
  return (
    <>
      <SectionTitle sub="Dopisywany dziennik działań (tylko menedżer).">Audyt</SectionTitle>
      <Card className="overflow-hidden">
        {list.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak wpisów.</div> : (
          <ul className="divide-y divide-slate-100 text-xs">
            {list.slice(0, 100).map((a) => (
              <li key={a.id} className="px-3 py-2">
                <div className="font-bold">{fmtDateTime(a.at)} · {a.actorRole} {a.actorId} · {a.action} · {a.result}</div>
                <div className="text-slate-500">cel: {a.target} {a.reason ? `· powód: ${a.reason}` : ""}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

