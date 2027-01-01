"use client";

import { command } from "@/lib/command";
import { useState } from "react";
import { Alert, Badge, Btn, Card, Field, InfoNote, Input, SectionTitle, Select, cx } from "./ui";
import { Cards, Orders, Invoices, Entry, Form, money } from "./Operations";
import { TxRow } from "./parts";
import type { BankCtx } from "./ctx";
import { DEPOSIT_RATES, LOAN_LABEL, depositInterest } from "@/lib/bank";
import { fmtCur, fmtDate, fmtDateTime, fmtPln, groupNumber, parsePln } from "@/lib/format";
import { CurrencyPanel, StatementPanel, SpendPanel, RecipientsPanel, NotificationsPanel, CardLimitsPanel, ComplaintsPanel } from "./UpdatePanels";

type Sub = "faktury" | "konta" | "oszczednosci" | "kantor" | "przelewy" | "kod" | "lokaty" | "kredyty" | "historia" | "wyciag" | "finanse" | "odbiorcy" | "powiadomienia" | "karty" | "reklamacje";

export function ClientView({ ctx }: { ctx: BankCtx }) {
  const { state, actor, run, busy } = ctx;
  const [sub, setSub] = useState<Sub>("konta");

  const accounts = ctx.accounts.filter((a) => a.id === ctx.activeAccountId);
  const txs = state.txs.filter((t) => t.accountId === ctx.activeAccountId);
  const deposits = state.deposits.filter((d) => d.accountId === ctx.activeAccountId && d.clientId === actor.id);
  const loans = state.loans.filter((l) => l.accountId === ctx.activeAccountId && l.clientId === actor.id);
  const codes = state.codes
    .filter((c) => c.accountId === ctx.activeAccountId && c.clientId === actor.id)
    .map((c) =>
      c.status === "active" && Date.parse(c.expiresAt) <= ctx.now.getTime() ? { ...c, status: "expired" } : c,
    );
  const [transferFrom, setTransferFrom] = useState(accounts[0]?.id ?? "");
  const [toNumber, setToNumber] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferTarget, setTransferTarget] = useState("");
  const [transferTitle, setTransferTitle] = useState("");

  const [codeAccount, setCodeAccount] = useState(accounts[0]?.id ?? "");
  const [codeAmount, setCodeAmount] = useState("");
  const [payCodeValue, setPayCodeValue] = useState("");
  const [payPin, setPayPin] = useState("");

  const [depAccount, setDepAccount] = useState(accounts[0]?.id ?? "");
  const [depAmount, setDepAmount] = useState("");
  const [depMonths, setDepMonths] = useState(12);

  const subs: { id: Sub; label: string }[] = [
    { id: "konta", label: "Konta i karty" },
    { id: "oszczednosci", label: "Oszczędności" },
    { id: "kantor", label: "Kantor i waluty" },
    { id: "przelewy", label: "Przelewy" },
    { id: "kod", label: "Płatność kodem" },
    { id: "lokaty", label: "Lokaty" },
    { id: "kredyty", label: "Kredyty" },
    { id: "historia", label: "Historia" },
    { id: "wyciag", label: "Wyciąg" },
    { id: "finanse", label: "Finanse" },
    { id: "odbiorcy", label: "Odbiorcy" },
    { id: "powiadomienia", label: "Powiadomienia" },
    { id: "karty", label: "Limity kart" },
    { id: "reklamacje", label: "Reklamacje" },
  ];

  if (!accounts.length) return <Alert tone="info">Brak rachunków. Skontaktuj się z menedżerem banku.</Alert>;
  if (accounts[0].kind === "business") subs.push({ id: "faktury", label: "Faktury" });
  return (
    <div className="space-y-4">
      <Field label="Aktywny rachunek">
        <Select value={ctx.activeAccountId} disabled={busy} onChange={(e) => ctx.setActiveAccountId(e.target.value)}>
          {ctx.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · …{a.number.slice(-4)} · {fmtCur(a.balance, a.currency)}
            </option>
          ))}
        </Select>
      </Field>
      {accounts[0].status === "blocked" && <Alert tone="error">Rachunek zablokowany</Alert>}
      {sub === "faktury" && <Invoices ctx={ctx} />}
      {sub === "kantor" && <CurrencyPanel ctx={ctx} />}
      <div className="no-print flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {subs.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSub(s.id)}
            className={cx(
              "h-10 cursor-pointer rounded-xl px-4 text-sm font-bold transition",
              sub === s.id ? "bg-red-600 text-white shadow-sm" : "text-slate-600 hover:bg-red-50",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {sub === "konta" ? (
        <>
          <SectionTitle sub="Konto osobiste albo firmowe. Numer konta, saldo i karty z kodem kreskowym.">
            Moje konta
          </SectionTitle>
          <div className="grid gap-4 lg:grid-cols-2">
            {accounts.map((a) => (
              <Card key={a.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-base font-extrabold text-slate-900">{a.name}</div>
                  <Badge color={a.kind === "business" ? "red" : "blue"}>
                  {a.kind === "business" ? "Firmowe" : a.kind === "savings" ? "Oszczędnościowe" : "Osobiste"}
                  {a.currency && a.currency !== "PLN" ? ` · ${a.currency}` : ""}
                </Badge>
                </div>
                <div className="mt-1 font-mono text-sm text-slate-600">{groupNumber(a.number)}</div>
                <div className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">{fmtCur(a.balance, a.currency)}</div>
                <div className="mt-1 text-xs text-slate-500">
                  Saldo · limit dzienny {a.dailyLimit ? fmtPln(a.dailyLimit) : "bez limitu"}{" "}
                  {a.parentId && " · subkonto"}
                </div>
              </Card>
            ))}
          </div>
          <SectionTitle sub="Karta ma unikalny kod kreskowy (do wydruku), PIN 4 cyfry i limity. Kartę można zablokować.">
            Moje karty
          </SectionTitle>
          <Cards ctx={ctx} accountId={ctx.activeAccountId} />{" "}
        </>
      ) : null}

      {sub === "oszczednosci" ? (
        <>
          <SectionTitle sub="Konto oszczędnościowe: saldo, historia wpłat i odsetek. Wypłata wymaga zatwierdzenia menedżera.">
            Oszczędności
          </SectionTitle>
          {(() => {
            const savs = state.accounts.filter(
              (a) => a.ownerType === "client" && a.ownerId === actor.id && a.kind === "savings" && a.status !== "closed",
            );
            const sav = savs[0];
            const personal = ctx.accounts.filter((a) => a.kind === "personal" && a.status === "active");
            if (!sav) {
              return <Card className="p-5 text-sm text-slate-500">Brak konta oszczędnościowego. Wniosek o otwarcie złożysz u pracownika banku.</Card>;
            }
            const savTxs = state.txs.filter((t) => t.accountId === sav.id);
            return (
              <div className="space-y-4">
                <Card className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-base font-extrabold text-slate-900">Konto oszczędnościowe</div>
                    <Badge color="blue">Oprocentowanie {sav.savingsRatePercent ?? 0}% miesięcznie</Badge>
                  </div>
                  <div className="text-sm text-slate-600">Numer: {groupNumber(sav.number)}</div>
                  <div className="text-3xl font-extrabold tracking-tight text-slate-900">{fmtCur(sav.balance, sav.currency)}</div>
                  <div className="text-xs text-slate-500">Saldo · Wypłata wymaga zatwierdzenia menedżera.</div>
                </Card>

                <Card className="p-5 space-y-3">
                  <SectionTitle sub="Wpłata z konta osobistego na konto oszczędnościowe – jedno kliknięcie.">
                    Przelej na konto oszczędnościowe
                  </SectionTitle>
                  <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                    <Entry name="sav-quick-amount" label="Kwota (zł)" inputMode="decimal" />
                    <Btn
                      disabled={busy || personal.length === 0}
                      onClick={() => {
                        const amt = (document.querySelector('input[name="sav-quick-amount"]') as HTMLInputElement)?.value;
                        return run(async () => command("transferToSavings", { clientId: ctx.actor.id, amount: money(amt) }));
                      }}
                    >
                      Przelej z osobistego na oszczędnościowe
                    </Btn>
                  </div>
                </Card>

                <Card className="p-5 space-y-3">
                  <SectionTitle sub="Zamknięcie konta i wypłata środków wymaga zatwierdzenia menedżera.">
                    Zamknij konto oszczędnościowe
                  </SectionTitle>
                  <Btn
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      run(async () => command("requestCloseSavingsAccount", { clientId: ctx.actor.id, savingsAccountId: sav.id }))
                    }
                  >
                    Złóż wniosek o zamknięcie i wypłatę
                  </Btn>
                </Card>

                <Card className="overflow-hidden">
                  <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-sm font-extrabold text-slate-700">
                    Historia wpłat i odsetek
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {savTxs.map((t) => (
                      <TxRow key={t.id} tx={t} />
                    ))}
                    {savTxs.length === 0 ? (
                      <li className="px-4 py-6 text-center text-sm text-slate-500">Brak transakcji.</li>
                    ) : null}
                  </ul>
                </Card>
              </div>
            );
          })()}
        </>
      ) : null}

      {sub === "przelewy" ? (
        <>
          <SectionTitle sub="Przelew natychmiastowy między kontami w banku: podaj numer konta odbiorcy, kwotę i tytuł.">
            Nowy przelew
          </SectionTitle>
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Z konta">
                <Select value={transferFrom} onChange={(e) => setTransferFrom(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {fmtCur(a.balance, a.currency)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Numer konta odbiorcy" hint="Podaj 26 cyfr numeru rachunku.">
                <Input
                  value={toNumber}
                  onChange={(e) => setToNumber(e.target.value)}
                  placeholder="26 cyfr"
                  inputMode="numeric"
                />
              </Field>
              <Field label={`Kwota (${(accounts.find((a) => a.id === transferFrom)?.currency) ?? "PLN"})`}>
                <Input
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="np. 150,00"
                  inputMode="decimal"
                />
              </Field>
              {(() => {
                const fromAcc = accounts.find((a) => a.id === transferFrom);
                const toAcc = state.accounts.find((a) => a.number.replace(/\s/g, "") === toNumber.replace(/\s/g, ""));
                const cross = !!toAcc && (toAcc.currency ?? "PLN") !== (fromAcc?.currency ?? "PLN");
                if (!cross) return null;
                return (
                  <>
                    <Field label={`Kwota docelowa (${toAcc!.currency})`} hint="Odbiorca dostanie tę kwotę.">
                      <Input
                        value={transferTarget}
                        onChange={(e) => setTransferTarget(e.target.value)}
                        placeholder="np. 150,00"
                        inputMode="decimal"
                      />
                    </Field>
                    <InfoNote>
                      Przewalutowanie: wyślesz {transferAmount || "0"} {fromAcc?.currency ?? "PLN"}, odbiorca dostanie {transferTarget || "0"} {toAcc!.currency}.
                    </InfoNote>
                  </>
                );
              })()}
              <Field label="Tytuł przelewu">
                <Input
                  value={transferTitle}
                  onChange={(e) => setTransferTitle(e.target.value)}
                  placeholder="np. Zakupy"
                  maxLength={80}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Btn
                disabled={busy}
                onClick={() => {
                  const amount = parsePln(transferAmount);
                  if (amount === null)
                    return void run(async () => {
                      throw new Error("Podaj poprawną kwotę, np. 150,00.");
                    });
                  const fromAcc = accounts.find((a) => a.id === transferFrom);
                  const toAcc = state.accounts.find((a) => a.number.replace(/\s/g, "") === toNumber.replace(/\s/g, ""));
                  const cross = !!toAcc && (toAcc.currency ?? "PLN") !== (fromAcc?.currency ?? "PLN");
                  const targetAmount = cross ? parsePln(transferTarget) : undefined;
                  if (cross && targetAmount === null)
                    return void run(async () => {
                      throw new Error("Podaj poprawną kwotę docelową przelewu.");
                    });
                  void run((s, now) => {
                    const msg = command("transfer", {
                      fromAccountId: transferFrom,
                      toNumber,
                      amount,
                      title: transferTitle,
                      targetAmount: targetAmount ?? undefined,
                    });
                    setTransferAmount("");
                    setTransferTarget("");
                    setTransferTitle("");
                    return msg;
                  });
                }}
              >
                Wyślij przelew
              </Btn>
            </div>
          </Card>
          <Orders ctx={ctx} />
          <InfoNote>
            Przelew w banku jest natychmiastowy. Odbiorca widzi pieniądze od razu, a obie strony mają wpis w historii.
          </InfoNote>
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-sm font-extrabold text-slate-700">
              Ostatnie przelewy
            </div>
            <ul className="divide-y divide-slate-100">
              {txs
                .filter((t) => t.type === "transfer_out" || t.type === "transfer_in")
                .slice(0, 12)
                .map((t) => (
                  <TxRow key={t.id} tx={t} />
                ))}
            </ul>
          </Card>
        </>
      ) : null}

      {sub === "kod" ? (
        <>
          <SectionTitle sub="Kod ala BLIK: 6 cyfr, ważny 10 minut, jednorazowy. Płatność potwierdzasz PIN-em klienta.">
            Płatność kodem
          </SectionTitle>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 text-sm font-extrabold text-slate-900">1. Wygeneruj kod</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Z konta">
                  <Select value={codeAccount} onChange={(e) => setCodeAccount(e.target.value)}>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {fmtCur(a.balance, a.currency)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Kwota płatności (zł)">
                  <Input
                    value={codeAmount}
                    onChange={(e) => setCodeAmount(e.target.value)}
                    placeholder="np. 25,00"
                    inputMode="decimal"
                  />
                </Field>
              </div>
              <div className="mt-4">
                <Btn
                  disabled={busy}
                  onClick={() => {
                    const amount = parsePln(codeAmount);
                    void run((s, now) => {
                      if (amount === null) throw new Error("Podaj poprawną kwotę, np. 25,00.");
                      const c = command("generateCode", { clientId: actor.id, accountId: codeAccount, amount });
                      setCodeAmount("");
                      return c;
                    });
                  }}
                >
                  Wygeneruj kod
                </Btn>
              </div>
              <div className="mt-4 space-y-2">
                {codes.slice(0, 4).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5"
                  >
                    <div>
                      <div className="font-mono text-xl font-extrabold tracking-widest text-slate-900">{c.code}</div>
                      <div className="text-xs text-slate-500">
                        {fmtPln(c.amount)} · do {fmtDateTime(c.expiresAt)}
                      </div>
                    </div>
                    <Badge color={c.status === "active" ? "green" : c.status === "used" ? "slate" : "amber"}>
                      {c.status === "active" ? "Aktywny" : c.status === "used" ? "Użyty" : "Wygasł"}
                    </Badge>
                  </div>
                ))}
                {codes.length === 0 ? (
                  <div className="text-sm text-slate-500">Brak kodów. Wygeneruj pierwszy.</div>
                ) : null}
              </div>
            </Card>
            <Card className="p-5">
              <div className="mb-1 text-sm font-extrabold text-slate-900">2. Zapłać kodem w sklepie (terminal)</div>
              <p className="mb-3 text-xs text-slate-500">
                Podaj kod z banku i PIN klienta. Terminal pobiera kwotę z konta i wysyła ją na konto firmowe sklepu. Kod
                działa tylko raz.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Kod 6-cyfrowy">
                  <Input
                    value={payCodeValue}
                    onChange={(e) => setPayCodeValue(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    inputMode="numeric"
                    className="font-mono text-lg tracking-widest"
                  />
                </Field>
                <Field label="PIN klienta">
                  <Input
                    value={payPin}
                    onChange={(e) => setPayPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="••••"
                    inputMode="numeric"
                    type="password"
                  />
                </Field>
              </div>
              <div className="mt-4">
                <Btn
                  disabled={busy}
                  onClick={() =>
                    void run((s, now) => {
                      const msg = command("payCode", { code: payCodeValue, pin: payPin });
                      setPayCodeValue("");
                      setPayPin("");
                      return msg;
                    })
                  }
                >
                  Zapłać kodem
                </Btn>
              </div>
              <Alert tone="info">Potwierdź płatność swoim PIN-em.</Alert>
            </Card>
          </div>
        </>
      ) : null}

      {sub === "lokaty" ? (
        <>
          <SectionTitle sub="Lokata to pieniądze odłożone na stały okres. Odsetki naliczają się codziennie i są wypłacane przy zamknięciu.">
            Lokaty
          </SectionTitle>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <Card className="p-5">
              <div className="mb-3 text-sm font-extrabold text-slate-900">Otwórz lokatę</div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Z konta">
                  <Select value={depAccount} onChange={(e) => setDepAccount(e.target.value)}>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Kwota (min. 100 zł)">
                  <Input
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    placeholder="np. 1000,00"
                    inputMode="decimal"
                  />
                </Field>
                <Field label="Okres">
                  <Select value={depMonths} onChange={(e) => setDepMonths(Number(e.target.value))}>
                    {DEPOSIT_RATES.map((o) => (
                      <option key={o.months} value={o.months}>
                        {o.months} mies. · {o.ratePercent}%
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="mt-4">
                <Btn
                  disabled={busy}
                  onClick={() => {
                    const amount = parsePln(depAmount);
                    void run((s, now) => {
                      if (amount === null) throw new Error("Podaj poprawną kwotę lokaty, np. 1000,00.");
                      const msg = command("openDeposit", {
                        clientId: actor.id,
                        accountId: depAccount,
                        amount,
                        months: depMonths,
                      });
                      setDepAmount("");
                      return msg;
                    });
                  }}
                >
                  Otwórz lokatę
                </Btn>
              </div>
            </Card>
            <Card className="p-5">
              <div className="mb-2 text-sm font-extrabold text-slate-900">Tabela oprocentowania</div>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {DEPOSIT_RATES.map((o) => (
                  <li key={o.months} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                    <span>{o.months} miesięcy</span>
                    <span className="font-extrabold text-red-700">{o.ratePercent}% w skali roku</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <SectionTitle sub="Przy zamknięciu po terminie wypłacamy odsetki w pełnej wysokości. Zerwanie przed terminem: kapitał i połowa naliczonych odsetek.">
            Moje lokaty
          </SectionTitle>
          <div className="grid gap-4 lg:grid-cols-2">
            {deposits.map((d) => {
              const accrued = d.status === "active" ? depositInterest(d, ctx.now) : d.interestPaid;
              const matured = ctx.now.getTime() >= Date.parse(d.closesAt);
              return (
                <Card key={d.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-base font-extrabold text-slate-900">
                      {fmtPln(d.amount)} · {d.months} mies. · {d.ratePercent}%
                    </div>
                    <Badge color={d.status === "active" ? "green" : d.status === "broken" ? "amber" : "slate"}>
                      {d.status === "active" ? "Aktywna" : d.status === "broken" ? "Zerwana" : "Zamknięta"}
                    </Badge>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Otwarta {fmtDate(d.openedAt)} · koniec {fmtDate(d.closesAt)} · konto{" "}
                    {accounts.find((a) => a.id === d.accountId)?.name ?? ""}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">
                        Odsetki {d.status === "active" ? "naliczone" : "wypłacone"}
                      </div>
                      <div className="font-extrabold text-emerald-700">+{fmtPln(accrued)}</div>
                    </div>
                    {d.status === "active" ? (
                      <div className="ml-auto flex flex-wrap gap-2">
                        {matured ? (
                          <Btn
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void run((s, now) => command("closeDeposit", { depositId: d.id, breakEarly: false }))
                            }
                          >
                            Zamknij i odbierz z odsetkami
                          </Btn>
                        ) : null}
                        <Btn
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void run((s, now) => command("closeDeposit", { depositId: d.id, breakEarly: true }))
                          }
                        >
                          Zerwij lokatę
                        </Btn>
                      </div>
                    ) : null}
                  </div>
                </Card>
              );
            })}
            {deposits.length === 0 ? <Card className="p-5 text-sm text-slate-500">Brak lokat.</Card> : null}
          </div>
        </>
      ) : null}

      {sub === "kredyty" ? (
        <>
          <SectionTitle sub="Wniosek o kredyt, pożyczkę albo kredyt hipoteczny składasz u pracownika banku. Menedżer zatwierdza albo odrzuca wniosek, a rata spłaca się automatycznie z konta.">
            Moje kredyty
          </SectionTitle>
          <div className="space-y-4">
            {loans.map((l) => {
              const unpaid = l.installments.filter((i) => i.status !== "paid");
              const overdue = l.installments.filter((i) => i.status === "overdue");
              const paidCount = l.installments.filter((i) => i.status === "paid").length;
              return (
                <Card key={l.id} className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                    <div>
                      <div className="text-base font-extrabold text-slate-900">
                        {LOAN_LABEL[l.kind]} · {fmtPln(l.amount)} · {l.months} mies. · {l.ratePercent}%
                      </div>
                      <div className="text-xs text-slate-500">
                        Cel: {l.purpose} · złożony {fmtDate(l.createdAt)}
                      </div>
                    </div>
                    <Badge
                      color={
                        l.status === "pending"
                          ? "amber"
                          : l.status === "approved"
                            ? "green"
                            : l.status === "rejected"
                              ? "red"
                              : "slate"
                      }
                    >
                      {l.status === "pending"
                        ? "Oczekuje na decyzję"
                        : l.status === "approved"
                          ? "Aktywny"
                          : l.status === "rejected"
                            ? "Odrzucony"
                            : "Spłacony"}
                    </Badge>
                  </div>
                  <div className="space-y-3 p-5">
                    {l.status === "rejected" ? (
                      <Alert tone="error">Powód odrzucenia: {l.rejectReason || "—"}</Alert>
                    ) : null}
                    {l.status === "pending" ? (
                      <Alert tone="info">Wniosek czeka na decyzję menedżera placówki.</Alert>
                    ) : null}
                    {l.status === "approved" ? (
                      <>
                        <div className="flex flex-wrap gap-4 text-sm">
                          <span>
                            Spłacono rat:{" "}
                            <b>
                              {paidCount}/{l.installments.length}
                            </b>
                          </span>
                          <span>
                            Do spłaty kapitału: <b>{fmtPln(unpaid.reduce((s, i) => s + i.principal, 0))}</b>
                          </span>
                          {overdue.length > 0 ? (
                            <span className="font-bold text-red-700">
                              Zaległe raty: {overdue.length} ({fmtPln(overdue.reduce((s, i) => s + i.total, 0))})
                            </span>
                          ) : null}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[520px] text-left text-sm">
                            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-3 py-2">Rata</th>
                                <th className="px-3 py-2">Termin</th>
                                <th className="px-3 py-2 text-right">Kapitał</th>
                                <th className="px-3 py-2 text-right">Odsetki</th>
                                <th className="px-3 py-2 text-right">Razem</th>
                                <th className="px-3 py-2">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {l.installments.map((i) => (
                                <tr key={i.no} className={i.status === "overdue" ? "bg-red-50" : ""}>
                                  <td className="px-3 py-2 font-bold">{i.no}</td>
                                  <td className="px-3 py-2">{fmtDate(i.dueDate)}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(i.principal)}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">{fmtPln(i.interest)}</td>
                                  <td className="px-3 py-2 text-right font-bold tabular-nums">{fmtPln(i.total)}</td>
                                  <td className="px-3 py-2">
                                    <Badge
                                      color={i.status === "paid" ? "green" : i.status === "overdue" ? "red" : "slate"}
                                    >
                                      {i.status === "paid"
                                        ? `Zapłacona ${fmtDate(i.paidAt)}`
                                        : i.status === "overdue"
                                          ? "Zaległa"
                                          : "Do zapłaty"}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <h3 className="font-bold">Wcześniejsza spłata bez odsetek</h3>
                        <Form
                          ctx={ctx}
                          label="Spłać część kapitału"
                          action={(s, n, get) =>
                            command("repayLoan", { loanId: l.id, mode: "partial", amount: money(get("amount")) })
                          }
                        >
                          <Entry name="amount" label="Kapitał (zł)" inputMode="decimal" />
                        </Form>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const installmentNos = new FormData(e.currentTarget).getAll("no").map(Number);
                            void run((s, n) =>
                              command("repayLoan", { loanId: l.id, mode: "installments", installmentNos }),
                            );
                          }}
                        >
                          <div className="my-2 grid max-h-40 overflow-auto sm:grid-cols-3">
                            {unpaid.map((i) => (
                              <label key={i.no} className="p-2 text-sm">
                                <input name="no" type="checkbox" value={i.no} /> Rata {i.no} · {fmtPln(i.principal)}
                              </label>
                            ))}
                          </div>
                          <Btn disabled={busy} variant="secondary">
                            Spłać wybrane raty
                          </Btn>
                        </form>
                        <Btn
                          disabled={busy}
                          onClick={() => void run((s, n) => command("repayLoan", { loanId: l.id, mode: "full" }))}
                        >
                          Spłać cały kapitał
                        </Btn>{" "}
                      </>
                    ) : null}
                  </div>
                </Card>
              );
            })}
            {loans.length === 0 ? (
              <Card className="p-5 text-sm text-slate-500">
                Brak kredytów. Wniosek złożysz u pracownika banku (logowanie PIN-em pracownika).
              </Card>
            ) : null}
          </div>
          <InfoNote>
            Raty są pobierane automatycznie z konta w dniu terminu. Gdy zabraknie pieniędzy, rata staje się zaległa.
            Wcześniejsza spłata to spłata kapitału bez przyszłych odsetek.
          </InfoNote>
        </>
      ) : null}

      {sub === "wyciag" ? <StatementPanel ctx={ctx} /> : null}
      {sub === "finanse" ? <SpendPanel ctx={ctx} /> : null}
      {sub === "odbiorcy" ? <RecipientsPanel ctx={ctx} /> : null}
      {sub === "powiadomienia" ? <NotificationsPanel ctx={ctx} /> : null}
      {sub === "karty" ? <CardLimitsPanel ctx={ctx} /> : null}
      {sub === "reklamacje" ? <ComplaintsPanel ctx={ctx} /> : null}
      {sub === "historia" ? (
        <>
          <SectionTitle sub="Operacje na wybranym koncie, od najnowszej.">Historia</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {txs.map((t) => (
                <TxRow key={t.id} tx={t} />
              ))}
              {txs.length === 0 ? (
                <li className="px-4 py-6 text-center text-sm text-slate-500">Brak transakcji.</li>
              ) : null}
            </ul>
          </Card>
        </>
      ) : null}
    </div>
  );
}
