"use client";

import { useState } from "react";
import { command } from "@/lib/command";
import { activeTariff, fxQuote, fxTable, type Currency } from "@/lib/bank";
import { Badge, Btn, Card, Field, Input, SectionTitle, Select } from "./ui";
import { fmtCur, fmtDate, fmtPln, parsePln } from "@/lib/format";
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
