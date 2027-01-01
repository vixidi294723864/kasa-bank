"use client";

import { command } from "@/lib/command";
import { useState } from "react";
import { Alert, Badge, Btn, Card, Field, InfoNote, Input, SectionTitle, Select, cx } from "./ui";
import { Cards, Form, Entry, money, Pin } from "./Operations";
import type { BankCtx } from "./ctx";
import {
  LOAN_LABEL,
  LOAN_RATES,
  clientAccounts as owned,
  EMPLOYMENT_LABEL,
  MARITAL_LABEL,
  type EmploymentType,
  type MaritalStatus,
  type LoanKind,
} from "@/lib/bank";
import { fmtDate, fmtPln, fmtCur, groupNumber, parsePln } from "@/lib/format";
import { AtmPanel, ShiftsPanel, TicketsPanel, ComplaintsPanel, AuditPanel, CollectionsPanel } from "./UpdatePanels";

type Sub = "klienci" | "gotowka" | "wnioski" | "kredyty" | "terminal" | "karty" | "bankomat" | "zmiany" | "zgloszenia" | "reklamacje" | "audyt" | "windykacja";

export function TellerView({ ctx }: { ctx: BankCtx }) {
  const { state, actor, run, busy } = ctx;
  const [sub, setSub] = useState<Sub>("klienci");
  const [loanFilter, setLoanFilter] = useState<"all" | "active" | "overdue" | "defaulted" | "paid" | "forgiven">("all");

  const clientAccounts = state.accounts.filter(
    (a) => a.status === "active" && (a.ownerType === "client" || a.ownerType === "store"),
  );

  const [cashAccount, setCashAccount] = useState(clientAccounts[0]?.id ?? "");
  const [cashKind, setCashKind] = useState<"deposit" | "withdraw">("deposit");
  const [cashAmount, setCashAmount] = useState("");

  const [loanClient, setLoanClient] = useState(state.clients[0]?.id ?? "");
  const client = state.clients.find((c) => c.id === loanClient) ?? state.clients[0];
  const loanAccounts = client ? owned(state, client).filter((a) => a.status === "active") : [];
  const [loanKind, setLoanKind] = useState<LoanKind>("credit");
  const [payCodeValue, setPayCodeValue] = useState("");
  const [payPin, setPayPin] = useState("");
  const [merchant, setMerchant] = useState(
    state.accounts.find((a) => a.ownerType === "store")?.number ??
      state.accounts.find((a) => a.ownerType === "bank")?.number ??
      "",
  );

  const subs: { id: Sub; label: string }[] = [
    { id: "klienci", label: "Klienci" },
    { id: "gotowka", label: "Wpłata / wypłata gotówkowa" },
    { id: "wnioski", label: "Wnioski kredytowe" },
    { id: "kredyty", label: "Kredyty" },
    { id: "terminal", label: "Terminal" },
    { id: "karty", label: "Karty" },
    { id: "bankomat", label: "Bankomat" },
    { id: "zmiany", label: "Zmiany" },
    { id: "zgloszenia", label: "Zgłoszenia" },
    { id: "reklamacje", label: "Reklamacje" },
    { id: "audyt", label: "Audyt" },
    { id: "windykacja", label: "Windykacja" },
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
          <SectionTitle sub="Konta klientów: numery, salda i historia. Pracownik banku obsługuje klientów, ale nie ma własnych pieniędzy na koncie służbowym.">
            Klienci banku
          </SectionTitle>
          <div className="space-y-4">
            {state.clients.map((c) => {
              const accs = owned(state, c);
              const ids = new Set(accs.map((a) => a.id));
              const txs = state.txs.filter((t) => ids.has(t.accountId)).slice(0, 5);
              return (
                <Card key={c.id} className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                    <div>
                      <div className="text-base font-extrabold text-slate-900">{c.name}</div>
                      <div className="text-xs text-slate-500">
                        {c.email} · tel. {c.phone}
                      </div>
                    </div>
                    {c.kasaStaffId && <Badge color="blue">KasaSklep</Badge>}
                  </div>
                  <div className="grid gap-3 p-5 sm:grid-cols-2">
                    {accs.map((a) => (
                      <div key={a.id} className="rounded-2xl border border-slate-200 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-800">{a.name}</span>
                          <Badge color={a.kind === "business" ? "red" : "slate"}>
                            {a.kind === "business" ? "Firmowe" : "Osobiste"}
                          </Badge>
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
                          <span className="truncate text-slate-700">
                            {fmtDate(t.createdAt)} · {t.title}
                          </span>
                          <span
                            className={cx(
                              "shrink-0 font-bold tabular-nums",
                              t.amount > 0 ? "text-emerald-700" : "text-slate-900",
                            )}
                          >
                            {t.amount > 0 ? "+" : "−"}
                            {fmtPln(Math.abs(t.amount))}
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
          <SectionTitle sub="Wpłata gotówkowa zwiększa saldo konta klienta, wypłata gotówkowa zmniejsza. Pracownik rejestruje operację w placówce.">
            Gotówka w placówce
          </SectionTitle>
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
                <Input
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                  placeholder="np. 200,00"
                  inputMode="decimal"
                />
              </Field>
            </div>
            <div className="mt-4">
              <Btn
                disabled={busy}
                onClick={() => {
                  const amount = parsePln(cashAmount);
                  void run((s, now) => {
                    if (amount === null) throw new Error("Podaj poprawną kwotę, np. 200,00.");
                    const msg = command("tellerCash", {
                      tellerId: actor.id,
                      accountId: cashAccount,
                      amount,
                      kind: cashKind,
                    });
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
            <Form
              ctx={ctx}
              label="Złóż wniosek"
              action={(s, n, get) =>
                command("submitLoan", {
                  tellerId: actor.id,
                  clientId: client?.id,
                  accountId: get("account"),
                  kind: loanKind,
                  amount: money(get("amount")),
                  purpose: get("purpose"),
                  months: Number(get("months")),
                  requestedRatePercent: Number(get("rate")),
                  monthlyIncome: money(get("income")),
                  otherObligations: money(get("other")),
                  maritalStatus: get("marital") as MaritalStatus,
                  age: Number(get("age")),
                  dependents: Number(get("dependents")),
                  employmentType: get("job") as EmploymentType,
                  employmentYears: Number(get("years")),
                  assetsValue: money(get("assets")),
                })
              }
            >
              <Field label="Klient">
                <Select value={client?.id ?? ""} onChange={(e) => setLoanClient(e.target.value)}>
                  {state.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.email}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Konto wypłaty i spłaty">
                <Select name="account" required key={client?.id}>
                  {loanAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · …{a.number.slice(-4)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Rodzaj">
                <Select value={loanKind} onChange={(e) => setLoanKind(e.target.value as LoanKind)}>
                  {Object.entries(LOAN_LABEL).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              <Entry
                name="rate"
                label="Proponowane oprocentowanie (%)"
                key={loanKind}
                defaultValue={LOAN_RATES[loanKind]}
                type="number"
                step=".01"
                min={1}
                max={30}
              />
              <Entry name="amount" label="Kwota (zł)" inputMode="decimal" />
              <Entry label="Okres (miesiące)" name="months" type="number" min={3} max={360} defaultValue={24} />
              <Entry name="purpose" label="Cel" minLength={3} />
              <Entry name="income" label="Miesięczny dochód netto (zł)" />
              <Entry name="other" label="Miesięczne zobowiązania (zł)" defaultValue={0} />
              <Entry name="assets" label="Majątek (zł)" defaultValue={0} />
              <Entry name="age" label="Wiek" type="number" min={18} max={100} />
              <Entry name="dependents" label="Osoby na utrzymaniu" type="number" min={0} defaultValue={0} />
              <Field label="Stan cywilny">
                <Select name="marital">
                  {Object.entries(MARITAL_LABEL).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Zatrudnienie">
                <Select name="job">
                  {Object.entries(EMPLOYMENT_LABEL).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              <Entry name="years" label="Staż pracy (lata)" type="number" min={0} step=".1" max={60} />
            </Form>
          </Card>
          <SectionTitle sub="Pracownik składa wniosek o konto oszczędnościowe. Menedżer zatwierdza i ustala oprocentowanie miesięczne.">
            Wnioski o konto oszczędnościowe
          </SectionTitle>
          <Card className="p-5">
            <Form
              ctx={ctx}
              label="Złóż wniosek"
              action={(s, n, get) =>
                command("submitSavingsRequest", {
                  tellerId: actor.id,
                  clientId: client?.id,
                  sourceAccountId: get("sav-source"),
                })
              }
            >
              <Field label="Klient">
                <Select value={client?.id ?? ""} onChange={(e) => setLoanClient(e.target.value)}>
                  {state.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.email}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Konto źródłowe">
                <Select name="sav-source" required key={client?.id}>
                  {loanAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · …{a.number.slice(-4)}
                    </option>
                  ))}
                </Select>
              </Field>
            </Form>
          </Card>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {(state.savingsRequests ?? []).map((r) => {
                const c = state.clients.find((x) => x.id === r.clientId);
                const had = state.accounts.filter((a) => a.ownerId === r.clientId && a.kind === "savings");
                return (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    <div className="font-bold text-slate-900">{c?.name ?? r.clientId} · {r.status}</div>
                    <div className="text-xs text-slate-500">
                      Złożono: {new Date(r.createdAt).toLocaleString("pl-PL")}
                      {had.length ? ` · Miał konto oszczędnościowe: ${had.length} (w tym zamknięte: ${had.filter((a) => a.status === "closed").length})` : " · Brak wcześniejszego konta oszczędnościowego"}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
          <SectionTitle>Wnioski i kredyty</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.loans.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <div className="font-bold text-slate-900">
                      {state.clients.find((c) => c.id === l.clientId)?.name ?? "—"} · {LOAN_LABEL[l.kind]} ·{" "}
                      {fmtCur(l.amount, l.currency)} · {l.months} mies.
                    </div>
                    <div className="text-xs text-slate-500">
                      Cel: {l.purpose} · złożony {fmtDate(l.createdAt)}
                    </div>
                    {l.status === "rejected" ? (
                      <div className="text-xs font-semibold text-red-700">Odrzucony: {l.rejectReason}</div>
                    ) : null}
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
                      ? "Oczekuje"
                      : l.status === "approved"
                        ? "Zatwierdzony"
                        : l.status === "rejected"
                          ? "Odrzucony"
                          : "Spłacony"}
                  </Badge>
                </li>
              ))}
              {state.loans.length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-slate-500">Brak wniosków.</li>
              ) : null}
            </ul>
          </Card>
        </>
      ) : null}

      {sub === "kredyty" ? (
        <>
          <SectionTitle sub="Monitoring kredytów (tylko podgląd).">
            Kredyty
          </SectionTitle>
          <div className="flex flex-wrap gap-2">
            {(["all", "active", "overdue", "defaulted", "paid", "forgiven"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setLoanFilter(f)}
                className={cx(
                  "h-8 cursor-pointer rounded-xl px-3 text-xs font-bold transition",
                  loanFilter === f ? "bg-red-600 text-white" : "text-slate-600 hover:bg-red-50",
                )}
              >
                {f === "all" ? "Wszystkie" : f === "active" ? "Aktywne" : f === "overdue" ? "Zaległe raty" : f === "defaulted" ? "Po terminie ostatniej raty" : f === "paid" ? "Spłacone" : "Umorzone"}
              </button>
            ))}
          </div>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.loans
                .filter((l) => {
                  if (loanFilter === "all") return true;
                  if (loanFilter === "active") return l.status === "approved";
                  if (loanFilter === "overdue") return l.installments.some((i) => i.status === "overdue");
                  if (loanFilter === "defaulted") return l.status === "defaulted";
                  if (loanFilter === "paid") return l.status === "paid";
                  if (loanFilter === "forgiven") return l.status === "forgiven";
                  return true;
                })
                .map((l) => {
                  const client = state.clients.find((c) => c.id === l.clientId);
                  const acc = state.accounts.find((a) => a.id === l.accountId);
                  const overdueCount = l.installments.filter((i) => i.status === "overdue").length;
                  const remaining = l.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.total + (i.penalty ?? 0), 0);
                  const penalties = l.installments.reduce((s, i) => s + (i.penalty ?? 0), 0);
                  const interest = l.installments.reduce((s, i) => s + i.interest, 0);
                  return (
                    <li key={l.id} className="px-5 py-3 text-sm">
                      <div className="font-bold text-slate-900">
                        {client?.name ?? "—"} · {LOAN_LABEL[l.kind]} · {fmtCur(l.amount, l.currency)}
                      </div>
                      <div className="text-xs text-slate-500">
                        pozostało {fmtCur(remaining, l.currency)} · zaległe raty: {overdueCount} · kary: {fmtCur(penalties, l.currency)} · odsetki: {fmtCur(interest, l.currency)}
                        {l.defaulted ? ` · saldo ujemne: ${fmtCur(l.defaultedAmount ?? 0, l.currency)}` : ""}
                        {l.forgiven ? ` · umorzono: ${fmtCur(l.forgivenAmount ?? 0, l.currency)}` : ""}
                      </div>
                      {acc && acc.balance < 0 ? (
                        <div className="text-xs font-semibold text-red-700">
                          Saldo ujemne konta: {fmtCur(acc.balance, acc.currency)} · pokryto z wpłat: {fmtCur(acc.negativeCovered ?? 0, acc.currency)}
                        </div>
                      ) : null}
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer font-bold text-slate-700">Historia rat</summary>
                        <ul className="mt-1 space-y-0.5 text-slate-600">
                          {l.installments.map((i) => (
                            <li key={i.no}>
                              Rata {i.no}: {fmtCur(i.total, l.currency)}{i.penalty ? ` + kara ${fmtCur(i.penalty, l.currency)}` : ""} · termin {fmtDate(i.dueDate)} · {i.status}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  );
                })}
              {state.loans.length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-slate-500">Brak kredytów.</li>
              ) : null}
            </ul>
          </Card>
        </>
      ) : null}

      {sub === "terminal" ? (
        <>
          <SectionTitle sub="Terminal przyjmuje 6-cyfrowy kod od klienta, sprawdza PIN klienta i pobiera kwotę z jego konta. Kod jest jednorazowy i ważny 10 minut.">
            Terminal
          </SectionTitle>
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-3">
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
                  void run((s, now) => {
                    const msg = command("payCode", { code: payCodeValue, pin: payPin, merchantNumber: merchant });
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
          <Card className="p-5 space-y-3">
            <h3 className="font-bold">Płatność kartą na konto sklepu</h3>
            <Form
              ctx={ctx}
              label="Pobierz z karty"
              action={(s, n, get) =>
                command("payByCard", {
                  cardNumber: get("number"),
                  barcode: get("number"),
                  pin: get("pin"),
                  amount: money(get("amount")),
                })
              }
            >
              <Entry name="number" label="Numer karty lub kod kreskowy" />
              <Pin />
              <Entry name="amount" label="Kwota (zł)" />
            </Form>
          </Card>
        </>
      ) : null}
      {sub === "karty" && <Cards ctx={ctx} />}
      {sub === "bankomat" && <AtmPanel ctx={ctx} />}
      {sub === "zmiany" && <ShiftsPanel ctx={ctx} />}
      {sub === "zgloszenia" && <TicketsPanel ctx={ctx} />}
      {sub === "reklamacje" && <ComplaintsPanel ctx={ctx} />}
      {sub === "audyt" && <AuditPanel ctx={ctx} />}
      {sub === "windykacja" && <CollectionsPanel ctx={ctx} />}
    </div>
  );
}
