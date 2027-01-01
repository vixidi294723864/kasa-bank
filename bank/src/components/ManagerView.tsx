"use client";

import { command } from "@/lib/command";
import { Administration, Clock, Assessment } from "./Administration";
import { Entry, Form, Pin } from "./Operations";
import { TellerView } from "./TellerView";
import { useState } from "react";
import { Badge, Btn, Card, Field, InfoNote, Input, SectionTitle, Select, cx } from "./ui";
import type { BankCtx } from "./ctx";
import { LOAN_LABEL, bankOperatingAccount } from "@/lib/bank";
import { fmtDate, fmtPln, fmtCur, parsePln } from "@/lib/format";
import { OfferPanel, TariffPanel, DashboardPanel, CompanyBalancePanel, AuditPanel, TicketsPanel, ComplaintsPanel, AtmPanel, ShiftsPanel, NotificationsPanel, BankCashPanel, CollectionsPanel } from "./UpdatePanels";

type Sub = "teller" | "admin" | "clock" | "statystyki" | "decyzje" | "kredyty" | "wyplaty" | "podatki" | "taryfy" | "oferta" | "dashboard" | "audyt" | "zgloszenia" | "reklamacje" | "bankomat" | "zmiany" | "saldo" | "gotowka" | "windykacja" | "pracownicy" | "oszczednosci";

export function ManagerView({ ctx }: { ctx: BankCtx }) {
  const { state, actor, run, busy } = ctx;
  const [sub, setSub] = useState<Sub>("statystyki");

  const [rates, setRates] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [savingsRates, setSavingsRates] = useState<Record<string, string>>({});
  const [savingsReasons, setSavingsReasons] = useState<Record<string, string>>({});
  const [salaryStaff, setSalaryStaff] = useState(state.staff[0]?.id ?? "");
  const [loanFilter, setLoanFilter] = useState<"all" | "active" | "overdue" | "defaulted" | "paid" | "forgiven">("all");
  const [penaltyPercentInput, setPenaltyPercentInput] = useState<string>("");
  const [forgiveReasons, setForgiveReasons] = useState<Record<string, string>>({});
  const [salaryAmount, setSalaryAmount] = useState("");
  const [salaryTitle, setSalaryTitle] = useState("Wynagrodzenie");

  const pending = state.loans.filter((l) => l.status === "pending");
  const savingsPending = (state.savingsRequests ?? []).filter((r) => r.status === "pending");
  const approved = state.loans.filter((l) => l.status === "approved" || l.status === "paid");
  const rejected = state.loans.filter((l) => l.status === "rejected");
  const allInstallments = state.loans.flatMap((l) => l.installments);
  const overdue = allInstallments.filter((i) => i.status === "overdue");
  const store = state.accounts.find((a) => a.ownerType === "store");
  const bank = bankOperatingAccount(state);
  const storeTxs = state.txs.filter((t) => t.accountId === store?.id).slice(0, 10);

  const stats = [
    { label: "Rachunek operacyjny banku", value: fmtPln(bank.balance), sub: bank.number },
    { label: "Wnioski (wszystkie)", value: String(state.loans.length), sub: `Oczekuje: ${pending.length}` },
    {
      label: "Wartość zatwierdzonych",
      value: fmtPln(approved.reduce((s, l) => s + l.amount, 0)),
      sub: `Zatwierdzone: ${approved.length} · odrzucone: ${rejected.length}`,
    },
    {
      label: "Zaległe raty",
      value: `${overdue.length}`,
      sub: `${fmtPln(overdue.reduce((s, i) => s + i.total, 0))} do zapłaty`,
    },
    {
      label: "Lokaty klientów",
      value: fmtPln(state.deposits.filter((d) => d.status === "active").reduce((s, d) => s + d.amount, 0)),
      sub: `Aktywne: ${state.deposits.filter((d) => d.status === "active").length}`,
    },
    {
      label: "Konta klientów",
      value: String(state.accounts.filter((a) => a.ownerType === "client").length),
      sub: `Klienci: ${state.clients.length}`,
    },
    {
      label: "Konto firmowe sklepu",
      value: store ? fmtPln(store.balance) : "Brak konta",
      sub: store?.number ?? "Oczekiwanie na właściciela sklepu",
    },
  ];

  const subs: { id: Sub; label: string }[] = [
    { id: "statystyki", label: "Statystyki" },
    { id: "teller", label: "Obsługa placówki" },
    { id: "admin", label: "Klienci i konta" },
    { id: "clock", label: "Zegar" },
    { id: "decyzje", label: `Decyzje kredytowe${pending.length > 0 ? ` (${pending.length})` : ""}` },
    { id: "kredyty", label: "Kredyty" },
    { id: "wyplaty", label: "Wynagrodzenia pracowników banku" },
    { id: "podatki", label: "Podatki" },
    { id: "taryfy", label: "Taryfy i raporty" },
    { id: "oferta", label: "Oferta produktów" },
    { id: "dashboard", label: "Dashboard" },
    { id: "audyt", label: "Audyt" },
    { id: "zgloszenia", label: "Zgłoszenia" },
    { id: "reklamacje", label: "Reklamacje" },
    { id: "bankomat", label: "Bankomat" },
    { id: "zmiany", label: "Zmiany" },
    { id: "saldo", label: "Saldo firmy" },
    { id: "gotowka", label: "Gotówka banku" },
    { id: "windykacja", label: "Windykacja" },
    { id: "pracownicy", label: "Pracownicy banku" },
    { id: "oszczednosci", label: "Oszczędności" },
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

      {sub === "teller" && <TellerView ctx={ctx} />}
      {sub === "taryfy" && <TariffPanel ctx={ctx} />}
      {sub === "oferta" && <OfferPanel ctx={ctx} />}
      {sub === "admin" && <Administration ctx={ctx} />}
      {sub === "clock" && <Clock ctx={ctx} />}
      {sub === "statystyki" ? (
        <>
          <SectionTitle sub="Podsumowanie placówki: wnioski kredytowe, ich wartość, zaległości, lokaty i konto firmowe sklepu.">
            Statystyki
          </SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map((s) => (
              <Card key={s.label} className="p-5">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{s.label}</div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{s.value}</div>
                <div className="mt-1 text-xs text-slate-500">{s.sub}</div>
              </Card>
            ))}
          </div>
          <SectionTitle sub="Ostatnie operacje na koncie firmowym sklepu.">Konto firmowe sklepu</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {storeTxs.map((t) => (
                <li key={t.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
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
              {storeTxs.length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-slate-500">Brak operacji.</li>
              ) : null}
            </ul>
          </Card>
        </>
      ) : null}

      {sub === "decyzje" ? (
        <>
          <SectionTitle sub="Menedżer zatwierdza wniosek (środki od razu wpływają na konto klienta, powstaje harmonogram rat) albo odrzuca z uzasadnieniem.">
            Decyzje kredytowe
          </SectionTitle>
          <div className="space-y-4">
            {pending.map((l) => (
              <Card key={l.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-extrabold text-slate-900">
                      {state.clients.find((c) => c.id === l.clientId)?.name ?? "—"} · {LOAN_LABEL[l.kind]} ·{" "}
                      {fmtCur(l.amount, l.currency)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {l.months} mies. · {l.ratePercent}% w skali roku · cel: {l.purpose} · złożony{" "}
                      {fmtDate(l.createdAt)}
                    </div>
                  </div>
                  <Badge color="amber">Oczekuje na decyzję</Badge>
                </div>
                <Assessment loan={l} rate={Number(rates[l.id] ?? l.ratePercent)} />
                {(() => {
                  const clientLoans = state.loans.filter((x) => x.clientId === l.clientId);
                  const paidCount = clientLoans.filter((x) => x.status === "paid").length;
                  const activeCount = clientLoans.filter((x) => x.status === "approved").length;
                  const defaultedCount = clientLoans.filter((x) => x.status === "defaulted" || x.installments.some((i) => i.status === "overdue")).length;
                  const had = state.accounts.filter((a) => a.ownerId === l.clientId && a.kind === "savings");
                  return (
                    <div className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                      <div className="font-bold text-slate-700">Historia klienta</div>
                      <div>Kredyty: {clientLoans.length} (aktywne: {activeCount}, spłacone: {paidCount}, z zaległościami: {defaultedCount})</div>
                      {had.length ? <div>Konto oszczędnościowe: miał {had.length} (zamknięte: {had.filter((a) => a.status === "closed").length})</div> : <div>Konto oszczędnościowe: brak historii</div>}
                    </div>
                  );
                })()}
                <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_2fr_auto]">
                  <Field label="Końcowe oprocentowanie (%)">
                    <Input
                      type="number"
                      min={1}
                      max={30}
                      step=".01"
                      value={rates[l.id] ?? l.ratePercent}
                      onChange={(e) => setRates({ ...rates, [l.id]: e.target.value })}
                    />
                  </Field>
                  <Field label="Uzasadnienie (wymagane przy odrzuceniu)">
                    <Input
                      value={reasons[l.id] ?? ""}
                      onChange={(e) => setReasons((r) => ({ ...r, [l.id]: e.target.value }))}
                      placeholder="np. za mała zdolność kredytowa"
                      maxLength={200}
                    />
                  </Field>
                  <div className="flex items-end gap-2">
                    <Btn
                      disabled={busy}
                      onClick={() =>
                        void run((s, now) =>
                          command("decideLoan", {
                            managerId: actor.id,
                            loanId: l.id,
                            approve: true,
                            finalRatePercent: Number(rates[l.id] ?? l.ratePercent),
                            reason: reasons[l.id] ?? "",
                          }),
                        )
                      }
                    >
                      Zatwierdź
                    </Btn>
                    <Btn
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void run((s, now) =>
                          command("decideLoan", {
                            managerId: actor.id,
                            loanId: l.id,
                            approve: false,
                            reason: reasons[l.id] ?? "",
                          }),
                        )
                      }
                    >
                      Odrzuć
                    </Btn>
                  </div>
                </div>
              </Card>
            ))}
            {pending.length === 0 ? (
              <Card className="p-5 text-sm text-slate-500">Brak wniosków oczekujących na decyzję.</Card>
            ) : null}
          </div>
          <SectionTitle sub="Menedżer zatwierdza wniosek i ustala oprocentowanie miesięczne. Po zatwierdzeniu powstaje konto oszczędnościowe klienta.">
            Decyzje: konta oszczędnościowe
          </SectionTitle>
          <div className="space-y-4">
            {savingsPending.map((r) => {
              const c = state.clients.find((x) => x.id === r.clientId);
              const had = state.accounts.filter((a) => a.ownerId === r.clientId && a.kind === "savings");
              return (
                <Card key={r.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-base font-extrabold text-slate-900">{c?.name ?? "—"} · wniosek o konto oszczędnościowe</div>
                      <div className="text-xs text-slate-500">Złożony {fmtDate(r.createdAt)}</div>
                      <div className="mt-1 text-xs text-slate-600">
                        {had.length
                          ? `Historia: miał konto oszczędnościowe (${had.length}, zamknięte: ${had.filter((a) => a.status === "closed").length})`
                          : "Historia: brak wcześniejszego konta oszczędnościowego"}
                      </div>
                    </div>
                    <Badge color="amber">Oczekuje</Badge>
                  </div>
                  <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_2fr_auto]">
                    <Field label="Oprocentowanie miesięczne (%)">
                      <Input
                        type="number"
                        min={0}
                        max={30}
                        step=".01"
                        value={savingsRates[r.id] ?? 0}
                        onChange={(e) => setSavingsRates({ ...savingsRates, [r.id]: e.target.value })}
                      />
                    </Field>
                    <Field label="Uzasadnienie (wymagane przy odrzuceniu)">
                      <Input
                        value={savingsReasons[r.id] ?? ""}
                        onChange={(e) => setSavingsReasons((x) => ({ ...x, [r.id]: e.target.value }))}
                        placeholder="np. brak historii"
                        maxLength={200}
                      />
                    </Field>
                    <div className="flex items-end gap-2">
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          void run((s, now) =>
                            command("decideSavingsRequest", {
                              managerId: actor.id,
                              requestId: r.id,
                              approve: true,
                              ratePercent: Number(savingsRates[r.id] ?? 0),
                              reason: savingsReasons[r.id] ?? "",
                            }),
                          )
                        }
                      >
                        Zatwierdź
                      </Btn>
                      <Btn
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run((s, now) =>
                            command("decideSavingsRequest", {
                              managerId: actor.id,
                              requestId: r.id,
                              approve: false,
                              reason: savingsReasons[r.id] ?? "",
                            }),
                          )
                        }
                      >
                        Odrzuć
                      </Btn>
                    </div>
                  </div>
                </Card>
              );
            })}
            {savingsPending.length === 0 ? (
              <Card className="p-5 text-sm text-slate-500">Brak wniosków o konto oszczędnościowe.</Card>
            ) : null}
          </div>
          <SectionTitle>Rozpatrzone wnioski</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.loans
                .filter((l) => l.status !== "pending")
                .map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                    <div>
                      <div className="font-bold text-slate-900">
                        {state.clients.find((c) => c.id === l.clientId)?.name ?? "—"} · {LOAN_LABEL[l.kind]} ·{" "}
                        {fmtCur(l.amount, l.currency)} · {l.months} mies.
                      </div>
                      <div className="text-xs text-slate-500">
                        Decyzja {fmtDate(l.decidedAt)} · {l.ratePercent}%{" "}
                        {l.rateChanged && "(wnioskowano " + l.requestedRatePercent + "%)"}
                        {l.status === "rejected" ? ` · powód: ${l.rejectReason}` : ""}
                      </div>
                    </div>
                    <Badge color={l.status === "approved" ? "green" : l.status === "rejected" ? "red" : "slate"}>
                      {l.status === "approved" ? "Zatwierdzony" : l.status === "rejected" ? "Odrzucony" : "Spłacony"}
                    </Badge>
                  </li>
                ))}
            </ul>
          </Card>
          <InfoNote>
            Raty pobiera automat z konta klienta w dniu terminu. Możesz uruchomić sprawdzenie od razu: „Pobierz należne
            raty”.
          </InfoNote>
          <Btn
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void run((s, now) => {
                return command("runAutomation", {});
              })
            }
          >
            Pobierz należne raty
          </Btn>
        </>
      ) : null}

      {sub === "kredyty" ? (
        <>
          <SectionTitle sub="Monitoring kredytów: aktywne, zaległe raty, po terminie ostatniej raty, spłacone, umorzone. Menedżer może umorzyć kredyt z uzasadnieniem.">
            Kredyty
          </SectionTitle>
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Field label="Kara za zaległą ratę (% odsetek, 0–200)">
                <Input
                  type="number"
                  min={0}
                  max={200}
                  step="any"
                  value={penaltyPercentInput ?? state.loanPenaltyPercent ?? 10}
                  onChange={(e) => setPenaltyPercentInput(e.target.value)}
                />
              </Field>
              <Btn
                size="sm"
                disabled={busy || (penaltyPercentInput != null && (penaltyPercentInput === "" || !Number.isFinite(Number(penaltyPercentInput)) || Number(penaltyPercentInput) < 0 || Number(penaltyPercentInput) > 200))}
                onClick={() =>
                  void run((s, now) => command("setLoanPenaltyPercent", { percent: Number(penaltyPercentInput ?? state.loanPenaltyPercent ?? 10) }))
                }
              >
                Zapisz procent kary
              </Btn>
            </div>
          </Card>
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
          <div className="space-y-3">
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
                  <Card key={l.id} className="p-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-base font-extrabold text-slate-900">
                        {client?.name ?? "—"} · {LOAN_LABEL[l.kind]} · {fmtCur(l.amount, l.currency)}
                      </div>
                      <Badge color={l.status === "forgiven" ? "slate" : l.status === "defaulted" ? "red" : l.status === "paid" ? "green" : "amber"}>
                        {l.status === "forgiven" ? "Umorzony" : l.status === "defaulted" ? "Po terminie ostatniej raty" : l.status === "paid" ? "Spłacony" : l.status === "approved" ? "Aktywny" : l.status}
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-500">
                      {l.months} mies. · {l.ratePercent}% · pozostało {fmtCur(remaining, l.currency)} · zaległe raty: {overdueCount} · kary: {fmtCur(penalties, l.currency)} · odsetki: {fmtCur(interest, l.currency)}
                      {l.defaulted ? ` · saldo ujemne: ${fmtCur(l.defaultedAmount ?? 0, l.currency)}` : ""}
                      {l.forgiven ? ` · umorzono: ${fmtCur(l.forgivenAmount ?? 0, l.currency)} (${l.forgivenReason})` : ""}
                    </div>
                    {acc && acc.balance < 0 ? (
                      <div className="text-xs font-semibold text-red-700">
                        Saldo ujemne konta: {fmtCur(acc.balance, acc.currency)} · pokryto z wpłat: {fmtCur(acc.negativeCovered ?? 0, acc.currency)}
                      </div>
                    ) : null}
                    <details className="text-sm">
                      <summary className="cursor-pointer font-bold text-slate-700">Historia rat</summary>
                      <ul className="mt-2 space-y-1 text-xs text-slate-600">
                        {l.installments.map((i) => (
                          <li key={i.no}>
                            Rata {i.no}: {fmtCur(i.total, l.currency)} (kapitał {fmtCur(i.principal, l.currency)}, odsetki {fmtCur(i.interest, l.currency)}){i.penalty ? ` + kara ${fmtCur(i.penalty, l.currency)}` : ""} · termin {fmtDate(i.dueDate)} · {i.status}
                          </li>
                        ))}
                      </ul>
                    </details>
                    {!l.forgiven && l.status !== "paid" && (
                      <div className="flex items-end gap-2">
                        <Input
                          placeholder="Uzasadnienie umorzenia"
                          value={forgiveReasons[l.id] ?? ""}
                          onChange={(e) => setForgiveReasons((r) => ({ ...r, [l.id]: e.target.value }))}
                        />
                        <Btn
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void run((s, now) =>
                              command("forgiveLoan", { loanId: l.id, reason: forgiveReasons[l.id] ?? "" }),
                            )
                          }
                        >
                          Umórz
                        </Btn>
                      </div>
                    )}
                    {!l.forgiven && l.status !== "paid" && (
                      <div className="flex flex-wrap gap-2">
                        {(["a", "b", "c"] as const).map((mode) => (
                          <Btn
                            key={mode}
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                              const reason = window.prompt("Uzasadnienie windykacji:") ?? "";
                              if (mode === "c" && !window.confirm("Wymagane zatwierdzenie menedżera. Kontynuować?")) return;
                              void run((s, now) =>
                                command("forecloseLoan", { loanId: l.id, mode, approved: mode === "c", reason }),
                              );
                            }}
                          >
                            Windykacja {mode.toUpperCase()}
                          </Btn>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            {state.loans.length === 0 ? (
              <Card className="p-5 text-sm text-slate-500">Brak kredytów.</Card>
            ) : null}
          </div>
        </>
      ) : null}

      {sub === "wyplaty" ? (
        <>
          <Card className="p-5 space-y-3">
            <SectionTitle>Nowy pracownik banku</SectionTitle>
            <Form
              ctx={ctx}
              label="Dodaj pracownika"
              action={(s, n, get) =>
                command("createBankEmployee", {
                  name: get("name"),
                  role: get("role") === "manager" ? "manager" : "teller",
                  pin: get("pin"),
                })
              }
            >
              <Entry label="Imię i nazwisko" name="name" />
              <Field label="Rola">
                <Select name="role">
                  <option value="teller">Pracownik</option>
                  <option value="manager">Menedżer</option>
                </Select>
              </Field>
              <Pin />
            </Form>
          </Card>
          <SectionTitle sub="Menedżer zleca wynagrodzenie pracownika banku. Pieniądze idą z rachunku operacyjnego banku na konto osobiste pracownika.">
            Wynagrodzenia pracowników banku
          </SectionTitle>
          <Card className="p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Pracownik">
                <Select
                  value={salaryStaff || state.staff[0]?.id || ""}
                  onChange={(e) => setSalaryStaff(e.target.value)}
                >
                  {state.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.role === "manager" ? "menedżer" : "pracownik"}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Kwota (zł)">
                <Input
                  value={salaryAmount}
                  onChange={(e) => setSalaryAmount(e.target.value)}
                  placeholder="np. 7000,00"
                  inputMode="decimal"
                />
              </Field>
              <Field label="Opis">
                <Input
                  value={salaryTitle}
                  onChange={(e) => setSalaryTitle(e.target.value)}
                  placeholder="np. Wynagrodzenie grudzień"
                  maxLength={80}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Btn
                disabled={busy}
                onClick={() => {
                  const amount = parsePln(salaryAmount);
                  void run((s, now) => {
                    if (amount === null) throw new Error("Podaj poprawną kwotę wynagrodzenia, np. 7000,00.");
                    const msg = command("orderSalary", {
                      managerId: actor.id,
                      staffId: salaryStaff || s.staff[0]?.id,
                      amount,
                      title: salaryTitle,
                    });
                    setSalaryAmount("");
                    return msg;
                  });
                }}
              >
                Zleć wypłatę
              </Btn>
            </div>
          </Card>
          {actor.role === "admin" && state.staff.length > 0 && (
            <Card className="p-5">
              <Form
                ctx={ctx}
                label="Ustaw nowy PIN pracownika"
                action={(_s, _n, get) => command("rotateStaffPin", { staffId: get("staff"), pin: get("pin") })}
              >
                <Field label="Pracownik">
                  <Select name="staff">
                    {state.staff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Pin />
              </Form>
            </Card>
          )}
          <SectionTitle>Konta osobiste pracowników banku</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            {state.staff.map((s) => {
              const acc = state.accounts.find((a) => a.id === s.accountId);
              return (
                <Card key={s.id} className="p-4">
                  <div className="text-sm font-extrabold text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500">
                    {s.role === "manager" ? "Menedżer" : "Pracownik"} · {acc?.number}
                  </div>
                  <div className="mt-2 text-xl font-extrabold text-slate-900">{fmtPln(acc?.balance ?? 0)}</div>
                </Card>
              );
            })}
          </div>
          <SectionTitle sub="Zlecenia przesłane z kasy (KasaSklep): bank przelewa kwoty netto pracowników sklepu z konta firmowego sklepu na ich konta osobiste w banku. Zlecenie widać też w kasie w zakładce „Wypłaty”.">
            Zlecenia wypłat z kasy
          </SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {(state.payoutOrders ?? []).map((o) => (
                <li key={o.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-extrabold text-slate-900">Zlecenie {o.id}</span>
                    <span className="text-xs text-slate-500">
                      {new Date(o.createdAt).toLocaleString("pl-PL")} · {o.period || "—"}
                    </span>
                    <Badge color={o.status === "paid" ? "green" : o.status === "partial" ? "amber" : "red"}>
                      {o.status === "paid" ? "wykonane" : o.status === "partial" ? "częściowo wykonane" : "nieudane"}
                    </Badge>
                  </div>
                  <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                    {o.items.map((it) => (
                      <li key={it.staffId}>
                        <span className="font-semibold text-slate-800">{it.name}</span> · {fmtPln(it.amount)} ·{" "}
                        {it.status === "paid" ? "wypłacono przelewem" : it.message}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
              {(state.payoutOrders ?? []).length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-slate-500">
                  Brak zleceń z kasy. Zlecenie wypłat sklep wysyła z zakładki „Wypłaty” w kasie.
                </li>
              ) : null}
            </ul>
          </Card>
          <SectionTitle>Historia wypłat</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.salaries.map((s) => (
                <li key={s.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                  <span className="truncate text-slate-700">
                    {fmtDate(s.paidAt)} · {state.staff.find((x) => x.id === s.staffId)?.name ?? "—"} · {s.title}
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-slate-900">−{fmtPln(s.amount)}</span>
                </li>
              ))}
              {state.salaries.length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-slate-500">Brak wypłat.</li>
              ) : null}
            </ul>
          </Card>
        </>
      ) : null}

      {sub === "dashboard" ? <DashboardPanel ctx={ctx} /> : null}
      {sub === "audyt" ? <AuditPanel ctx={ctx} /> : null}
      {sub === "zgloszenia" ? <TicketsPanel ctx={ctx} /> : null}
      {sub === "reklamacje" ? <ComplaintsPanel ctx={ctx} /> : null}
      {sub === "bankomat" ? <AtmPanel ctx={ctx} /> : null}
      {sub === "zmiany" ? <ShiftsPanel ctx={ctx} /> : null}
      {sub === "saldo" ? <CompanyBalancePanel ctx={ctx} /> : null}
      {sub === "gotowka" ? <BankCashPanel ctx={ctx} /> : null}
      {sub === "windykacja" ? <CollectionsPanel ctx={ctx} /> : null}
      {sub === "pracownicy" ? (
        <>
          <Card className="p-5 space-y-3">
            <SectionTitle>Nowy pracownik banku</SectionTitle>
            <Form
              ctx={ctx}
              label="Dodaj pracownika"
              action={(s, n, get) =>
                command("createBankEmployee", {
                  name: get("name"),
                  role: get("role") === "manager" ? "manager" : "teller",
                  pin: get("pin"),
                })
              }
            >
              <Entry label="Imię i nazwisko" name="name" />
              <Field label="Rola">
                <Select name="role">
                  <option value="teller">Pracownik</option>
                  <option value="manager">Menedżer</option>
                </Select>
              </Field>
              <Pin />
            </Form>
          </Card>
          <Card className="overflow-hidden">
            <SectionTitle sub="Lista pracowników banku i ich kont osobistych.">Pracownicy banku</SectionTitle>
            <div className="space-y-4">
              {state.staff.map((s) => {
                const acc = state.accounts.find((a) => a.id === s.accountId);
                const client = state.clients.find((c) => c.id === (s.clientId || acc?.ownerId));
                return (
                  <Card key={s.id} className="p-5 space-y-3">
                    <div className="font-bold">{s.name} · {s.role === "manager" ? "menedżer" : "pracownik"}</div>
                    <div className="text-xs text-slate-500">PIN pracownika: {s.pin} · konto: {acc?.number ?? "—"} · saldo: {fmtCur(acc?.balance ?? 0, acc?.currency ?? "PLN")}</div>
                    {client ? (
                      <div className="text-xs text-slate-600">Klient: {client.email} · logowanie emailem i PIN-em (4 cyfry) działa jak dla zwykłego klienta.</div>
                    ) : null}
                    {client ? (
                      <Form
                        ctx={ctx}
                        label="Zapisz dane logowania"
                        action={(st, n, get) =>
                          command("updateClient", {
                            clientId: client.id,
                            name: get("name") || client.name,
                            email: get("email"),
                            password: get("password"),
                            pin: get("pin"),
                          })
                        }
                      >
                        <Entry label="Imię i nazwisko" name="name" defaultValue={client.name} />
                        <Entry label="E-mail" name="email" type="email" defaultValue={client.email} />
                        <Entry label="Hasło" name="password" type="password" minLength={6} />
                        <Entry label="Nowy PIN (opcjonalny)" name="pin" type="password" pattern="[0-9]{4}" required={false} />
                      </Form>
                    ) : null}
                  </Card>
                );
              })}
              {state.staff.length === 0 ? <div className="p-4 text-sm text-slate-500">Brak pracowników banku.</div> : null}
            </div>
          </Card>
        </>
      ) : null}
      {sub === "oszczednosci" ? (
        <>
          <SectionTitle sub="Wnioski o konto oszczędnościowe i otwarte konta.">Oszczędności</SectionTitle>
          <div className="space-y-4">
            {(state.savingsRequests ?? []).filter((r) => r.status === "pending").map((r) => {
              const c = state.clients.find((x) => x.id === r.clientId);
              const had = state.accounts.filter((a) => a.ownerId === r.clientId && a.kind === "savings");
              return (
                <Card key={r.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-base font-extrabold text-slate-900">{c?.name ?? "—"} · wniosek o konto oszczędnościowe</div>
                      <div className="text-xs text-slate-500">Złożony {fmtDate(r.createdAt)}</div>
                      <div className="mt-1 text-xs text-slate-600">
                        {had.length ? `Historia: miał konto oszczędnościowe (${had.length})` : "Historia: brak wcześniejszego konta oszczędnościowego"}
                      </div>
                    </div>
                    <Badge color="amber">Oczekuje</Badge>
                  </div>
                  <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_2fr_auto]">
                    <Field label="Oprocentowanie miesięczne (%)">
                      <Input
                        type="number"
                        min={0}
                        max={30}
                        step=".01"
                        value={savingsRates[r.id] ?? 0}
                        onChange={(e) => setSavingsRates({ ...savingsRates, [r.id]: e.target.value })}
                      />
                    </Field>
                    <Field label="Uzasadnienie (wymagane przy odrzuceniu)">
                      <Input
                        value={savingsReasons[r.id] ?? ""}
                        onChange={(e) => setSavingsReasons((x) => ({ ...x, [r.id]: e.target.value }))}
                        placeholder="np. brak historii"
                        maxLength={200}
                      />
                    </Field>
                    <div className="flex items-end gap-2">
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          void run((s, now) =>
                            command("decideSavingsRequest", {
                              managerId: actor.id,
                              requestId: r.id,
                              approve: true,
                              ratePercent: Number(savingsRates[r.id] ?? 0),
                              reason: savingsReasons[r.id] ?? "",
                            }),
                          )
                        }
                      >
                        Zatwierdź
                      </Btn>
                      <Btn
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run((s, now) =>
                            command("decideSavingsRequest", {
                              managerId: actor.id,
                              requestId: r.id,
                              approve: false,
                              reason: savingsReasons[r.id] ?? "",
                            }),
                          )
                        }
                      >
                        Odrzuć
                      </Btn>
                    </div>
                  </div>
                </Card>
              );
            })}
            {(state.savingsRequests ?? []).filter((r) => r.status === "pending").length === 0 ? (
              <Card className="p-5 text-sm text-slate-500">Brak wniosków o konto oszczędnościowe.</Card>
            ) : null}
          </div>
          <SectionTitle>Otwarte konta oszczędnościowe</SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.accounts.filter((a) => a.kind === "savings" && a.status === "active").map((a) => {
                const c = state.clients.find((x) => x.id === a.ownerId);
                return (
                  <li key={a.id} className="px-4 py-3 text-sm">
                    <div className="font-bold">{c?.name ?? "—"} · {a.number}</div>
                    <div className="text-xs text-slate-500">Saldo: {fmtCur(a.balance, a.currency)} · oprocentowanie: {a.savingsRatePercent ?? 0}% miesięcznie</div>
                  </li>
                );
              })}
              {state.accounts.filter((a) => a.kind === "savings" && a.status === "active").length === 0 ? (
                <li className="px-4 py-3 text-sm text-slate-500">Brak otwartych kont oszczędnościowych.</li>
              ) : null}
            </ul>
          </Card>
          <SectionTitle>Wnioski o zamknięcie i wypłatę</SectionTitle>
          <div className="space-y-4">
            {(state.savingsCloseRequests ?? []).filter((r) => r.status === "pending").map((r) => {
              const c = state.clients.find((x) => x.id === r.clientId);
              const acc = state.accounts.find((a) => a.id === r.savingsAccountId);
              return (
                <Card key={r.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-base font-extrabold text-slate-900">{c?.name ?? "—"} · zamknięcie konta oszczędnościowego</div>
                      <div className="text-xs text-slate-500">Złożony {fmtDate(r.createdAt)} · kwota {fmtCur(r.amount, acc?.currency ?? "PLN")}</div>
                    </div>
                    <Badge color="amber">Oczekuje</Badge>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Btn
                      disabled={busy}
                      onClick={() => void run((s, now) => command("decideSavingsCloseRequest", { managerId: ctx.actor.id, requestId: r.id, approve: true }))}
                    >
                      Zatwierdź
                    </Btn>
                    <Btn
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void run((s, now) => command("decideSavingsCloseRequest", { managerId: ctx.actor.id, requestId: r.id, approve: false, reason: savingsReasons[r.id] ?? "" }))}
                    >
                      Odrzuć
                    </Btn>
                  </div>
                </Card>
              );
            })}
            {(state.savingsCloseRequests ?? []).filter((r) => r.status === "pending").length === 0 ? (
              <Card className="p-5 text-sm text-slate-500">Brak wniosków o zamknięcie.</Card>
            ) : null}
          </div>
        </>
      ) : null}
      {sub === "podatki" ? (
        <>
          <SectionTitle sub="Podatki sklepu: VAT liczony z paragonów kasy (23% wliczone w cenę) oraz PIT i ZUS z kasy. Zapłata idzie z konta firmowego sklepu.">
            Podatki
          </SectionTitle>
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-3">
              <Btn
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void run(async (s, now) => {
                    return command("syncTaxes", {});
                  })
                }
              >
                Odczytaj paragony kasy i policz VAT
              </Btn>
              <span className="text-xs text-slate-500">
                Dane pochodzą z tabeli paragonów kasy (Supabase), bez zmiany tabel kasy.
              </span>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {state.taxes.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {t.kind} za {t.period} · {fmtPln(t.amount)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {t.note}
                      {t.status === "paid" ? ` · zapłacony ${fmtDate(t.paidAt)}` : ""}
                    </div>
                  </div>
                  {t.status === "due" ? (
                    <Btn
                      size="sm"
                      disabled={busy}
                      onClick={() => void run((s, now) => command("payTax", { taxId: t.id }))}
                    >
                      Zapłać z konta firmowego
                    </Btn>
                  ) : (
                    <Badge color="green">Zapłacony</Badge>
                  )}
                </li>
              ))}
              {state.taxes.length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-slate-500">Brak podatków.</li>
              ) : null}
            </ul>
          </Card>
          <InfoNote>
            VAT = sprzedaż brutto × 23 / 123. Płatność obciąża konto firmowe sklepu (saldo:{" "}
            {store ? fmtPln(store.balance) : "Brak konta"}).
          </InfoNote>
        </>
      ) : null}
    </div>
  );
}
