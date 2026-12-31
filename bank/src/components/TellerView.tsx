"use client";

import { useState } from "react";
import { Alert, Badge, Btn, Card, Field, InfoNote, Input, SectionTitle, Select, cx } from "./ui";
import { CardView } from "./parts";
import type { BankCtx } from "./ctx";
import {
  LOAN_LABEL,
  LOAN_RATES,
  payCode,
  setCardActive,
  submitLoan,
  tellerCash,
  type LoanKind,
} from "@/lib/bank";
import { fmtDate, fmtPln, groupNumber, parsePln } from "@/lib/format";

type Sub = "klienci" | "gotowka" | "wnioski" | "terminal" | "karty";

export function TellerView({ ctx }: { ctx: BankCtx }) {
  const { state, actor, run, busy } = ctx;
  const [sub, setSub] = useState<Sub>("klienci");

  const clientAccounts = state.accounts.filter((a) => a.ownerType === "client");

  const [cashAccount, setCashAccount] = useState(clientAccounts[0]?.id ?? "");
  const [cashKind, setCashKind] = useState<"deposit" | "withdraw">("deposit");
  const [cashAmount, setCashAmount] = useState("");

  const [loanClient, setLoanClient] = useState(state.clients[0]?.id ?? "");
  const loanAccounts = clientAccounts.filter((a) => a.ownerId === loanClient);
  const [loanAccount, setLoanAccount] = useState(loanAccounts[0]?.id ?? "");
  const [loanKind, setLoanKind] = useState<LoanKind>("credit");
  const [loanAmount, setLoanAmount] = useState("");
  const [loanMonths, setLoanMonths] = useState("24");
  const [loanPurpose, setLoanPurpose] = useState("");

  const [payCodeValue, setPayCodeValue] = useState("");
  const [payPin, setPayPin] = useState("");
  const [merchant, setMerchant] = useState(state.accounts.find((a) => a.ownerType === "store")?.number ?? "");

  const subs: { id: Sub; label: string }[] = [
    { id: "klienci", label: "Klienci" },
    { id: "gotowka", label: "Wpłata / wypłata gotówkowa" },
    { id: "wnioski", label: "Wnioski kredytowe" },
    { id: "terminal", label: "Terminal – płatność kodem" },
    { id: "karty", label: "Karty" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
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

      {sub === "klienci" ? (
        <>
          <SectionTitle sub="Konta klientów: numery, salda i historia. Pracownik banku obsługuje klientów, ale nie ma własnych pieniędzy na koncie służbowym.">Klienci banku</SectionTitle>
          <div className="space-y-4">
            {state.clients.map((c) => {
              const accs = state.accounts.filter((a) => a.ownerId === c.id && a.ownerType === "client");
              const ids = new Set(accs.map((a) => a.id));
              const txs = state.txs.filter((t) => ids.has(t.accountId)).slice(0, 5);
              return (
                <Card key={c.id} className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                    <div>
                      <div className="text-base font-extrabold text-slate-900">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.email} · tel. {c.phone}</div>
                    </div>
                    <Badge color="blue">PIN klienta: {c.pin}</Badge>
                  </div>
                  <div className="grid gap-3 p-5 sm:grid-cols-2">
                    {accs.map((a) => (
                      <div key={a.id} className="rounded-2xl border border-slate-200 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-800">{a.name}</span>
                          <Badge color={a.kind === "business" ? "red" : "slate"}>{a.kind === "business" ? "Firmowe" : "Osobiste"}</Badge>
                        </div>
                        <div className="mt-1 font-mono text-xs text-slate-500">{groupNumber(a.number)}</div>
                        <div className="mt-2 text-2xl font-extrabold text-slate-900">{fmtPln(a.balance)}</div>
                      </div>
                    ))}
                  </div>
                  {txs.length > 0 ? (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                      {txs.map((t) => (
                        <li key={t.id} className="flex justify-between gap-3 px-5 py-2 text-sm">
                          <span className="truncate text-slate-700">{fmtDate(t.createdAt)} · {t.title}</span>
                          <span className={cx("shrink-0 font-bold tabular-nums", t.amount > 0 ? "text-emerald-700" : "text-slate-900")}>
                            {t.amount > 0 ? "+" : "−"}{fmtPln(Math.abs(t.amount))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      {sub === "gotowka" ? (
        <>
          <SectionTitle sub="Wpłata gotówkowa zwiększa saldo konta klienta, wypłata gotówkowa zmniejsza. Pracownik rejestruje operację w placówce.">Gotówka w placówce</SectionTitle>
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Konto klienta">
                <Select value={cashAccount} onChange={(e) => setCashAccount(e.target.value)}>
                  {clientAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {fmtPln(a.balance)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Rodzaj operacji">
                <Select value={cashKind} onChange={(e) => setCashKind(e.target.value as "deposit" | "withdraw")}>
                  <option value="deposit">Wpłata gotówki</option>
                  <option value="withdraw">Wypłata gotówki</option>
                </Select>
              </Field>
              <Field label="Kwota (zł)">
                <Input value={cashAmount} onChange={(e) => setCashAmount(e.target.value)} placeholder="np. 200,00" inputMode="decimal" />
              </Field>
            </div>
            <div className="mt-4">
              <Btn
                disabled={busy}
                onClick={() => {
                  const amount = parsePln(cashAmount);
                  void run((s) => {
                    if (amount === null) throw new Error("Podaj poprawną kwotę, np. 200,00.");
                    const msg = tellerCash(s, { tellerId: actor.id, accountId: cashAccount, amount, kind: cashKind });
                    setCashAmount("");
                    return msg;
                  });
                }}
              >
                Zarejestruj operację
              </Btn>
            </div>
          </Card>
        </>
      ) : null}

      {sub === "wnioski" ? (
        <>
          <SectionTitle sub="Pracownik składa wniosek w imieniu klienta. Menedżer zatwierdza albo odrzuca z uzasadnieniem. Po zatwierdzeniu środki wpływają na konto, a rata spłaca się automatycznie.">
            Wnioski kredytowe
          </SectionTitle>
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Klient">
                <Select
                  value={loanClient}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setLoanClient(cid);
                    const first = clientAccounts.find((a) => a.ownerId === cid);
                    setLoanAccount(first?.id ?? "");
                  }}
                >
                  {state.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Konto do wypłaty">
                <Select value={loanAccount} onChange={(e) => setLoanAccount(e.target.value)}>
                  {loanAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Rodzaj" hint={`Oprocentowanie: ${LOAN_RATES[loanKind]}% w skali roku`}>
                <Select value={loanKind} onChange={(e) => setLoanKind(e.target.value as LoanKind)}>
                  <option value="loan">Pożyczka</option>
                  <option value="credit">Kredyt</option>
                  <option value="mortgage">Kredyt hipoteczny</option>
                </Select>
              </Field>
              <Field label="Kwota (zł)">
                <Input value={loanAmount} onChange={(e) => setLoanAmount(e.target.value)} placeholder="np. 5000,00" inputMode="decimal" />
              </Field>
              <Field label="Okres spłaty (miesiące)">
                <Input value={loanMonths} onChange={(e) => setLoanMonths(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="np. 24" inputMode="numeric" />
              </Field>
              <Field label="Cel">
                <Input value={loanPurpose} onChange={(e) => setLoanPurpose(e.target.value)} placeholder="np. Naprawa samochodu" maxLength={120} />
              </Field>
            </div>
            <div className="mt-4">
              <Btn
                disabled={busy}
                onClick={() => {
                  const amount = parsePln(loanAmount);
                  void run((s) => {
                    if (amount === null) throw new Error("Podaj poprawną kwotę wniosku, np. 5000,00.");
                    const msg = submitLoan(s, {
                      tellerId: actor.id,
                      clientId: loanClient,
                      accountId: loanAccount,
                      kind: loanKind,
                      amount,
                      months: Number(loanMonths),
                      purpose: loanPurpose,
                    });
                    setLoanAmount("");
                    setLoanPurpose("");
                    return msg;
                  });
                }}
              >
                Złóż wniosek
              </Btn>
            </div>
          </Card>
          <SectionTitle>Wnioski i kredyty</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.loans.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <div className="font-bold text-slate-900">
                      {state.clients.find((c) => c.id === l.clientId)?.name ?? "—"} · {LOAN_LABEL[l.kind]} · {fmtPln(l.amount)} · {l.months} mies.
                    </div>
                    <div className="text-xs text-slate-500">Cel: {l.purpose} · złożony {fmtDate(l.createdAt)}</div>
                    {l.status === "rejected" ? <div className="text-xs font-semibold text-red-700">Odrzucony: {l.rejectReason}</div> : null}
                  </div>
                  <Badge color={l.status === "pending" ? "amber" : l.status === "approved" ? "green" : l.status === "rejected" ? "red" : "slate"}>
                    {l.status === "pending" ? "Oczekuje" : l.status === "approved" ? "Zatwierdzony" : l.status === "rejected" ? "Odrzucony" : "Spłacony"}
                  </Badge>
                </li>
              ))}
              {state.loans.length === 0 ? <li className="px-5 py-6 text-center text-sm text-slate-500">Brak wniosków.</li> : null}
            </ul>
          </Card>
        </>
      ) : null}

      {sub === "terminal" ? (
        <>
          <SectionTitle sub="Terminal przyjmuje 6-cyfrowy kod od klienta, sprawdza PIN klienta i pobiera kwotę z jego konta. Kod jest jednorazowy i ważny 10 minut.">
            Terminal – płatność kodem
          </SectionTitle>
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Kod 6-cyfrowy">
                <Input value={payCodeValue} onChange={(e) => setPayCodeValue(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" inputMode="numeric" className="font-mono text-lg tracking-widest" />
              </Field>
              <Field label="PIN klienta">
                <Input value={payPin} onChange={(e) => setPayPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" inputMode="numeric" type="password" />
              </Field>
              <Field label="Konto odbiorcy (np. sklep)">
                <Select value={merchant} onChange={(e) => setMerchant(e.target.value)}>
                  {state.accounts
                    .filter((a) => a.ownerType === "store" || a.ownerType === "bank")
                    .map((a) => (
                      <option key={a.id} value={a.number}>
                        {a.name}
                      </option>
                    ))}
                </Select>
              </Field>
            </div>
            <div className="mt-4">
              <Btn
                disabled={busy}
                onClick={() =>
                  void run((s) => {
                    const msg = payCode(s, { code: payCodeValue, pin: payPin, merchantNumber: merchant });
                    setPayCodeValue("");
                    setPayPin("");
                    return msg;
                  })
                }
              >
                Pobierz płatność
              </Btn>
            </div>
          </Card>
          <InfoNote>Kody demo generuje klient w zakładce „Płatność kodem”. W przyszłości ten terminal połączy się z kasą sklepową.</InfoNote>
        </>
      ) : null}

      {sub === "karty" ? (
        <>
          <SectionTitle sub="Pracownik może zablokować albo odblokować kartę klienta (np. po zgłoszeniu zgubienia).">Karty klientów</SectionTitle>
          <div className="grid gap-4 lg:grid-cols-2">
            {state.cards.map((c) => (
              <CardView
                key={c.id}
                card={c}
                accountName={state.accounts.find((a) => a.id === c.accountId)?.name ?? ""}
                busy={busy}
                onToggle={() => void run((s) => setCardActive(s, { cardId: c.id, active: !c.active, actorId: actor.id }))}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
