"use client";

// Płatności (karta/gotówka), paragon po zakupie, okno kodu skanera.
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  Printer,
  ScanBarcode,
  Smartphone,
  Unlink,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ReceiptPreview } from "@/components/ReceiptView";
import { Alert, Btn, Field, Input, Modal, Spinner, cx } from "@/components/ui";
import { BANK_PIN_THRESHOLD, BankRejected, OperatorLoginFailed, bankPay } from "@/lib/bank-integration";
import { pointsToGrosze } from "@/lib/money";
import { fmtPln, fmtPlnPlain, fmtPoints, parsePln } from "@/lib/money";
import type { Customer, PaymentMethod, Receipt, Store } from "@/lib/types";

/* ------------------------------ PŁATNOŚĆ ------------------------------ */

export interface PaymentResult {
  pointsUsed: number;
  method: PaymentMethod;
  cashGiven: number;
  change: number;
}

export function PaymentModal({
  total,
  customer,
  pointsPercent,
  onConfirm,
  onClose,
  bankEnabled = true,
  secureBankPay,
}: {
  /** Kwota do zapłaty przed odjęciem punktów (grosze). */
  total: number;
  customer: Customer | null;
  pointsPercent: number;
  onConfirm: (result: PaymentResult) => Promise<void>;
  onClose: () => void;
  bankEnabled?: boolean;
  secureBankPay?: (payload: Parameters<typeof bankPay>[0], pointsUsed: number) => Promise<void>;
}) {
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [pointsStr, setPointsStr] = useState("");
  const [cashStr, setCashStr] = useState("");
  const [cardState, setCardState] = useState<"idle" | "processing" | "done">("idle");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Płatność przez BankSawrk (prawdziwa: karta z kodem kreskowym/numerem albo kod 6-cyfrowy).
  const [bankOpen, setBankOpen] = useState(Boolean(secureBankPay));
  const [bankMethod, setBankMethod] = useState<"card" | "code">("card");
  const [bankCardOrBarcode, setBankCardOrBarcode] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [bankPin, setBankPin] = useState("");
  const [bankError, setBankError] = useState("");

  const maxPoints = customer ? Math.min(customer.points, Math.floor(total) / 100) : 0;
  const pointsEntered = Number(pointsStr.replace(",", ".")) || 0;
  const pointsUsed = customer ? Math.max(0, Math.min(maxPoints, Math.round(pointsEntered * 100) / 100)) : 0;
  const pointsGrosze = pointsToGrosze(pointsUsed);
  const due = Math.max(0, total - pointsGrosze);

  const cashGiven = parsePln(cashStr);
  const change = cashGiven !== null ? cashGiven - due : 0;
  const pointsEarned = Math.round(((due * pointsPercent) / 100) * 100) / 100;
  const pointsTooHigh = Boolean(customer && pointsEntered > maxPoints + 0.001);

  const quickCash = useMemo(() => {
    const opts = new Set<number>();
    opts.add(due);
    for (const v of [1000, 2000, 5000, 10000, 20000, 50000]) if (v > due) opts.add(v);
    // Zaokrąglenie w górę do pełnych 10 zł.
    const rounded = Math.ceil(due / 1000) * 1000;
    if (rounded > due && rounded <= 50000) opts.add(rounded);
    return [...opts].sort((a, b) => a - b).slice(0, 6);
  }, [due]);

  async function confirmCard() {
    if (cardState !== "idle" || bankAttempt.current) return;
    setError("");
    setCardState("processing");
    await new Promise((r) => setTimeout(r, 1700));
    setCardState("done");
    await new Promise((r) => setTimeout(r, 550));
    await finalize({ pointsUsed, method: "card", cashGiven: due, change: 0 });
  }

  async function confirmCash() {
    if (bankAttempt.current) return;
    if (cashGiven === null) {
      setError("Wpisz kwotę otrzymaną od klienta.");
      return;
    }
    if (cashGiven < due) {
      setError("Otrzymana gotówka jest za mała.");
      return;
    }
    await finalize({ pointsUsed, method: "cash", cashGiven, change: cashGiven - due });
  }

  const bankAttempt = useRef<{
    id: ReturnType<typeof crypto.randomUUID>;
    payload: Parameters<typeof bankPay>[0];
    pointsUsed: number;
  } | null>(null);
  async function confirmBank() {
    if (busy || cardState !== "idle") return;
    setBankError("");
    setError("");
    const raw = bankCardOrBarcode.replace(/\D/g, "");
    if (!bankAttempt.current && bankMethod === "card" && !raw) {
      setBankError("Wpisz numer karty albo zeskanuj kod kreskowy karty.");
      return;
    }
    if (!bankAttempt.current && bankMethod === "code" && bankCode.replace(/\D/g, "").length !== 6) {
      setBankError("Wpisz 6-cyfrowy kod z banku.");
      return;
    }
    setBusy(true);
    const wasPending = Boolean(bankAttempt.current);
    try {
      const attempt = bankAttempt.current ?? {
        id: crypto.randomUUID(),
        payload: {
          method: bankMethod,
          amount: due,
          cardNumber: bankMethod === "card" && raw.length !== 13 ? raw : undefined,
          barcode: bankMethod === "card" && raw.length === 13 ? raw : undefined,
          code: bankMethod === "code" ? bankCode.replace(/\D/g, "") : undefined,
          pin: bankPin.replace(/\D/g, ""),
          title: "Zakup w sklepie",
        },
        pointsUsed,
      };
      if (secureBankPay) {
        await secureBankPay(attempt.payload, attempt.pointsUsed);
        setBankPin("");
        setBankCode("");
        setBankCardOrBarcode("");
        setBusy(false);
        return;
      }
      bankAttempt.current = attempt;
      await bankPay(attempt.payload, attempt.id);
      setCardState("done");
      await finalize({ pointsUsed: attempt.pointsUsed, method: "card", cashGiven: attempt.payload.amount, change: 0 });
    } catch (e) {
      if (e instanceof BankRejected || (!wasPending && e instanceof OperatorLoginFailed)) bankAttempt.current = null;
      setBankError(e instanceof Error ? e.message : "Bank odrzucił płatność.");
      setBusy(false);
    }
  }

  async function finalize(result: PaymentResult) {
    setBusy(true);
    try {
      await onConfirm(result);
    } catch (e) {
      setError(
        bankAttempt.current
          ? "Płatność zapisana w banku. Ponów zapis paragonu tym samym przyciskiem."
          : e instanceof Error
            ? e.message
            : "Nie udało się zapisać paragonu.",
      );
      setCardState("idle");
      setBusy(false);
    }
  }

  const locked = cardState !== "idle" || busy;

  return (
    <Modal
      open
      onClose={() => {
        if (!locked && !bankAttempt.current) onClose();
      }}
      title="Płatność"
      subtitle={customer ? `Klient: ${customer.firstName} ${customer.lastName}` : "Bez karty klienta"}
      size="lg"
    >
      <div className="flex flex-col gap-5">
        {/* Kwota */}
        <div className="flex items-end justify-between gap-4 rounded-3xl bg-slate-900 px-6 py-5 text-white">
          <div>
            <div className="text-sm font-medium text-slate-300">Do zapłaty</div>
            {pointsGrosze > 0 ? (
              <div className="text-sm text-emerald-300">
                {fmtPln(total)} − punkty {fmtPln(pointsGrosze)}
              </div>
            ) : null}
          </div>
          <div className="text-5xl font-extrabold tabular-nums tracking-tight">{fmtPln(due)}</div>
        </div>

        {/* Punkty */}
        {customer ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-emerald-900">
                Punkty klienta: {fmtPoints(customer.points)}{" "}
                <span className="font-normal text-emerald-700">(1 punkt = 1 zł)</span>
              </div>
              <button
                type="button"
                disabled={locked || maxPoints <= 0}
                onClick={() => setPointsStr(String(maxPoints).replace(".", ","))}
                className="cursor-pointer text-sm font-bold text-emerald-700 hover:underline disabled:opacity-40"
              >
                Użyj maksymalnie ({fmtPoints(maxPoints)})
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Input
                inputMode="decimal"
                value={pointsStr}
                disabled={locked}
                onChange={(e) => {
                  setPointsStr(e.target.value.replace(/[^\d.,]/g, ""));
                  setError("");
                }}
                placeholder="0"
                className="h-11 max-w-[140px] bg-white text-center font-bold"
              />
              <span className="text-sm text-emerald-900">
                = rabat <b>{fmtPln(pointsGrosze)}</b>
              </span>
              {pointsUsed > 0 || pointsEarned > 0 ? (
                <span className="text-sm text-emerald-800">
                  Po zakupie klient będzie miał{" "}
                  <b>{fmtPoints(Math.round((customer.points - pointsUsed + pointsEarned) * 100) / 100)}</b> (+
                  {fmtPoints(pointsEarned)})
                </span>
              ) : null}
            </div>
            {pointsTooHigh ? (
              <div className="mt-2 text-sm font-medium text-rose-700">
                Maksymalnie można użyć {fmtPoints(maxPoints)} (saldo lub wartość rachunku).
              </div>
            ) : null}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
            Ten paragon nie ma karty klienta. Punkty naliczają się tylko paragonom z klientem programu lojalnościowego.
          </div>
        )}

        {/* Metoda płatności */}
        <div>
          <div className="mb-2 text-sm font-semibold text-slate-700">Sposób płatności</div>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { id: "card", label: secureBankPay ? "BankSawrk" : "Karta", icon: CreditCard, hint: secureBankPay ? "Karta lub kod z banku" : "Symulacja terminala" },
                { id: "cash", label: "Gotówka", icon: Banknote, hint: "Reszta dla klienta" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={locked || Boolean(bankAttempt.current)}
                onClick={() => {
                  setMethod(m.id);
                  if (secureBankPay) setBankOpen(m.id === "card");
                  setError("");
                }}
                className={cx(
                  "flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 text-left transition active:scale-[0.98] disabled:opacity-60",
                  method === m.id
                    ? "border-emerald-500 bg-emerald-50"
                    : "border-slate-200 bg-white hover:border-slate-300",
                )}
              >
                <m.icon className={cx("h-7 w-7", method === m.id ? "text-emerald-700" : "text-slate-500")} />
                <span>
                  <span className="block text-lg font-bold text-slate-900">{m.label}</span>
                  <span className="text-xs text-slate-500">{m.hint}</span>
                </span>
              </button>
            ))}
          </div>
          {bankEnabled && <>
          {/* Płatność przez bank BankSawrk: karta (kod kreskowy/numer) albo kod 6-cyfrowy. */}
          {!secureBankPay && <button
            type="button"
            disabled={locked || pointsTooHigh || Boolean(bankAttempt.current)}
            onClick={() => setBankOpen((o) => !o)}
            className={cx(
              "mt-2 flex w-full cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition active:scale-[0.99] disabled:opacity-50",
              bankOpen ? "border-red-500 bg-red-50" : "border-red-200 bg-white hover:bg-red-50",
            )}
          >
            <Landmark className="h-6 w-6 text-red-600" />
            <span>
              <span className="block text-sm font-bold text-slate-900">Zapłać przez BankSawrk</span>
              <span className="text-xs text-slate-500">
                Karta bankowa (kod kreskowy) albo kod 6-cyfrowy z banku – prawdziwe saldo w banku
              </span>
            </span>
          </button>}
          {bankOpen && method === "card" && cardState === "idle" ? (
            <div className="mt-2 space-y-3 rounded-2xl border border-red-200 bg-red-50/40 p-4">
              <div className="flex gap-2">
                {(
                  [
                    { id: "card", label: "Karta bankowa" },
                    { id: "code", label: "Kod z banku (6 cyfr)" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setBankMethod(m.id);
                      setBankError("");
                    }}
                    className={cx(
                      "h-10 cursor-pointer rounded-xl border px-3 text-sm font-bold transition",
                      bankMethod === m.id
                        ? "border-red-500 bg-white text-red-700"
                        : "border-slate-200 bg-white/60 text-slate-600",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {bankMethod === "card" ? (
                <Field
                  label="Numer karty albo kod kreskowy karty"
                  hint="Wpisz 16 cyfr karty (np. 5160000011112222) albo zeskanuj 13-cyfrowy kod kreskowy."
                >
                  <Input
                    value={bankCardOrBarcode}
                    disabled={locked}
                    onChange={(e) => {
                      setBankCardOrBarcode(e.target.value);
                      setBankError("");
                    }}
                    placeholder="Numer karty lub kod kreskowy"
                    className="bg-white font-mono"
                  />
                </Field>
              ) : (
                <Field
                  label="6-cyfrowy kod płatności z banku"
                  hint="Klient generuje kod w banku (ważny 10 minut, jednorazowy)."
                >
                  <Input
                    value={bankCode}
                    disabled={locked}
                    onChange={(e) => {
                      setBankCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                      setBankError("");
                    }}
                    placeholder="000000"
                    inputMode="numeric"
                    className="bg-white text-center font-mono text-xl font-bold tracking-widest"
                  />
                </Field>
              )}
              <Field
                label={bankMethod === "card" ? "PIN karty" : "PIN klienta z banku"}
                hint={
                  bankMethod === "card"
                    ? `Wymagany przy kwocie od 50 zł (teraz: ${fmtPln(due)}).`
                    : "Zawsze wymagany przy płatności kodem."
                }
              >
                <Input
                  value={bankPin}
                  disabled={locked}
                  onChange={(e) => {
                    setBankPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                    setBankError("");
                  }}
                  placeholder="••••"
                  inputMode="numeric"
                  type="password"
                  className="bg-white text-center font-mono text-xl tracking-widest"
                />
              </Field>
              {bankError ? <Alert tone="error">{bankError}</Alert> : null}
              <Btn
                className="w-full"
                size="lg"
                onClick={confirmBank}
                disabled={locked || (pointsTooHigh && !bankAttempt.current) || (Boolean(secureBankPay) && due === 0)}
              >
                {busy ? <Spinner /> : <Landmark className="h-5 w-5" />}{" "}
                {bankAttempt.current ? "Ponów tę samą operację" : "Zapłać przez bank " + fmtPln(due)}
              </Btn>
              <p className="text-xs text-slate-500">
                Bank sprawdza kartę albo kod, saldo i limity. Po potwierdzeniu kwota schodzi z konta klienta na konto
                firmowe sklepu z tytułem „Zakup w sklepie”.
                {due >= BANK_PIN_THRESHOLD ? "" : " Przy kwocie poniżej 50 zł PIN karty nie jest wymagany."}
              </p>
            </div>
          ) : null}
          </>}
        </div>

        {/* Karta */}
        {method === "card" ? (!secureBankPay && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 p-5 text-center">
            {cardState === "idle" ? (
              <>
                <p className="text-sm text-slate-600">Przyłóż kartę do terminala (symulacja płatności).</p>
                <Btn
                  size="xl"
                  className="w-full max-w-xs"
                  onClick={confirmCard}
                  disabled={locked || pointsTooHigh || Boolean(bankAttempt.current)}
                >
                  <CreditCard className="h-6 w-6" /> Płacę kartą {fmtPln(due)}
                </Btn>
              </>
            ) : cardState === "processing" ? (
              <>
                <div className="grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-700">
                  <Spinner className="h-8 w-8" />
                </div>
                <div className="font-bold text-slate-800">Przetwarzanie płatności…</div>
                <div className="text-sm text-slate-500">Nie zamykaj okna.</div>
              </>
            ) : (
              <>
                <div className="grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-9 w-9" />
                </div>
                <div className="text-xl font-extrabold text-emerald-700">Zapłacone kartą</div>
                <div className="text-sm text-slate-500">Zapisywanie paragonu…</div>
              </>
            )}
          </div>
        )) : (
          <div className="rounded-2xl border border-slate-200 p-5">
            <Field label="Otrzymano od klienta (gotówka)">
              <Input
                inputMode="decimal"
                value={cashStr}
                disabled={locked}
                onChange={(e) => {
                  setCashStr(e.target.value.replace(/[^\d.,]/g, ""));
                  setError("");
                }}
                placeholder="np. 50,00"
                className="h-14 text-center text-2xl font-bold"
              />
            </Field>
            <div className="mt-3 flex flex-wrap gap-2">
              {quickCash.map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={locked}
                  onClick={() => setCashStr(fmtPlnPlain(v))}
                  className="h-11 cursor-pointer rounded-xl bg-slate-100 px-4 text-base font-bold text-slate-800 transition hover:bg-emerald-100 hover:text-emerald-800 active:scale-95 disabled:opacity-50"
                >
                  {v === due ? "Dokładnie " : ""}
                  {fmtPln(v)}
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-5 py-4">
              <span className="font-semibold text-amber-900">Reszta do wydania</span>
              <span
                className={cx("text-3xl font-extrabold tabular-nums", change < 0 ? "text-rose-600" : "text-amber-900")}
              >
                {cashGiven === null ? "—" : change < 0 ? `brakuje ${fmtPln(-change)}` : fmtPln(change)}
              </span>
            </div>
            <Btn
              size="xl"
              className="mt-4 w-full"
              onClick={confirmCash}
              disabled={locked || cashGiven === null || cashGiven < due || pointsTooHigh}
            >
              {busy ? <Spinner /> : <CheckCircle2 className="h-6 w-6" />} Zapłacone gotówką
            </Btn>
          </div>
        )}

        {error ? <Alert tone="error">{error}</Alert> : null}
      </div>
    </Modal>
  );
}

/* ------------------------------ PARAGON ------------------------------ */

export function ReceiptModal({
  receipt,
  store,
  onClose,
  closeLabel = "Gotowe",
  title = "Paragon",
  subtitle,
  children,
}: {
  receipt: Receipt;
  store: Store;
  onClose: () => void;
  closeLabel?: string;
  title?: string;
  subtitle?: string;
  /** Dodatkowa treść pod paragonem (np. zwrot po zapłacie, zmiana punktów). */
  children?: ReactNode;
}) {
  const width = store.paperWidth === 80 ? "80mm" : "58mm";
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size="md"
      headerRight={
        <Btn variant="dark" onClick={() => window.print()} className="hidden sm:inline-flex">
          <Printer className="h-4 w-4" /> Drukuj paragon
        </Btn>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <div className="w-full overflow-x-auto rounded-2xl bg-slate-100 p-4">
          <ReceiptPreview receipt={receipt} store={store} paperWidth={store.paperWidth} />
        </div>
        {children}
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Btn variant="secondary" size="lg" onClick={() => window.print()} className="sm:hidden">
            <Printer className="h-5 w-5" /> Drukuj paragon
          </Btn>
          <Btn size="lg" className="sm:ml-auto" onClick={onClose}>
            {closeLabel}
          </Btn>
        </div>
        <p className="text-center text-xs text-slate-500">
          „Drukuj paragon” otwiera okno drukowania przeglądarki. Wybierz drukarkę termiczną ({store.paperWidth} mm) albo
          „Zapisz jako PDF”.
        </p>
      </div>

      {/* Ukryty obszar, który trafia tylko na wydruk. */}
      <div id="print-area" style={{ ["--paper-width" as string]: width }}>
        <ReceiptPreview receipt={receipt} store={store} paperWidth={store.paperWidth} scale="print" />
      </div>
      <style>{`@page { size: ${width} auto; margin: 2mm; }`}</style>
    </Modal>
  );
}

/* ------------------------------ SKANER ------------------------------ */

export interface ScanAck {
  ok: boolean;
  kind: "product" | "customer" | "manager" | "unknown";
  text: string;
  at: number;
}

export function ScannerModal({
  code,
  qty,
  connected,
  acks,
  onClose,
  onUnpair,
}: {
  code: string;
  qty: number;
  connected: boolean;
  acks: ScanAck[];
  onClose: () => void;
  onUnpair: () => void;
}) {
  const digits = code.padStart(6, " ").split("");
  return (
    <Modal
      open
      onClose={onClose}
      title="Skaner na telefonie"
      subtitle="Telefon jako skaner kodów kreskowych dla tej kasy"
      size="lg"
    >
      <div className="flex flex-col gap-5">
        <div className="rounded-3xl bg-slate-900 px-6 py-7 text-center text-white">
          <div className="mb-4 flex items-center justify-center gap-2 text-sm font-medium text-slate-300">
            <Smartphone className="h-4 w-4" /> Wpisz ten kod na telefonie na stronie{" "}
            <b className="text-white">/skaner</b>
          </div>
          <div className="flex items-center justify-center gap-2 sm:gap-3">
            {digits.map((d, i) => (
              <span
                key={i}
                className="grid h-16 w-12 place-items-center rounded-2xl bg-white/10 text-4xl font-extrabold tabular-nums sm:h-20 sm:w-16 sm:text-5xl"
              >
                {d}
              </span>
            ))}
          </div>
          <div
            className={cx(
              "mt-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold",
              connected ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-slate-300",
            )}
          >
            <span className={cx("h-2 w-2 rounded-full", connected ? "bg-emerald-400" : "bg-slate-400 anim-pulse")} />
            {connected ? "Telefon podłączony" : "Czekam na telefon…"}
          </div>
        </div>

        <div
          className={cx(
            "flex items-start gap-3 rounded-2xl p-4 text-sm",
            connected ? "bg-emerald-50 text-emerald-900" : "bg-slate-50 text-slate-600",
          )}
        >
          <ScanBarcode className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <b>Możesz zamknąć to okno.</b> Skaner zostaje połączony, dopóki nie dotkniesz przycisku <b>Odłącz</b>. Przy
            ikonce skanera świeci się wtedy zielona kropka. Po odświeżeniu strony kasa pamięta parowanie.
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
            <b>Produkt:</b> dodaje się do paragonu. Dwa skany to dwie sztuki.
          </div>
          <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
            <b>Wiele sztuk:</b> w kasie ustaw ilość (teraz: <b>×{qty}</b>) albo wybierz ją na telefonie. Pierwszy skan
            doda tyle sztuk.
          </div>
          <div className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
            <b>Karta klienta:</b> skan numeru karty dodaje klienta do rachunku.
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <ScanBarcode className="h-4 w-4" /> Ostatnie skany
          </div>
          {acks.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">Jeszcze nic nie zeskanowano.</div>
          ) : (
            <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto">
              {acks.map((a, i) => (
                <li
                  key={i}
                  className={cx(
                    "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium",
                    a.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-800",
                  )}
                >
                  {a.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
                  {a.text}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Btn
            variant="secondary"
            size="lg"
            className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
            onClick={onUnpair}
          >
            <Unlink className="h-5 w-5" /> Odłącz
          </Btn>
          <Btn size="lg" onClick={onClose}>
            Zamknij okno (skaner działa dalej)
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
