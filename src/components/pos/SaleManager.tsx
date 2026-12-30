"use client";

// Podnoszenie uprawnień kartą menedżera/właściciela (tylko na jeden paragon):
// okno logowania menedżera, zmiana punktów klienta, zwrot pozycji lub całego paragonu po zapłacie.
import { Camera, Coins, KeyRound, Minus, Plus, RotateCcw, ScanBarcode, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alert, Btn, Field, Input, Modal, Spinner, cx } from "@/components/ui";
import { computeReceiptRefund, refundableQty } from "@/lib/cart";
import { fmtPln, fmtPoints, fmtQty } from "@/lib/money";
import type { Customer, Receipt } from "@/lib/types";

/* ------------------------------ LOGOWANIE MENEDŻERA ------------------------------ */

export function ManagerLoginModal({
  mode,
  scannerConnected,
  scannerCode,
  oneTimeScanner,
  onStartOneTimeScanner,
  onOpenScanner,
  onCamera,
  onSubmit,
  onClose,
}: {
  /** "cart" – przy kasie (przed płatnością), "receipt" – po zakupach (ekran paragonu). */
  mode: "cart" | "receipt";
  scannerConnected: boolean;
  scannerCode: string;
  oneTimeScanner: boolean;
  onStartOneTimeScanner: () => void;
  onOpenScanner: () => void;
  onCamera: () => void;
  /** Zwraca true, gdy kod należy do menedżera/właściciela i uprawnienia zostały podniesione. */
  onSubmit: (code: string) => boolean;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const digits = scannerCode.padStart(6, " ").split("");

  function manual(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.replace(/\D/g, "");
    if (clean.length < 6) {
      setError("Wpisz 9-cyfrowy kod karty menedżera lub właściciela.");
      return;
    }
    if (!onSubmit(clean)) {
      setError("Nie rozpoznano karty. Sprawdź kod i spróbuj ponownie.");
      setCode("");
      return;
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Logowanie menedżera"
      subtitle="Podnieś uprawnienia na jeden paragon"
      size="md"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-2xl bg-violet-50 p-4 text-sm text-violet-900">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <b>Karta menedżera lub właściciela</b> pozwala na tym paragonie: zrobić zwrot pozycji lub całego paragonu po zapłacie, zmienić punkty klienta, dać rabat niestandardowy albo zmienić promocje. Uprawnienia kończą się po zapłacie i zamknięciu paragonu.
          </div>
        </div>

        {/* Skaner telefonu */}
        {scannerConnected ? (
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
            <div>
              <b>Skaner połączony.</b> Zeskanuj teraz kartę menedżera lub właściciela telefonem.
            </div>
          </div>
        ) : mode === "receipt" ? (
          oneTimeScanner ? (
            <div className="rounded-2xl bg-slate-900 px-4 py-4 text-center text-white">
              <div className="text-sm font-medium text-slate-300">Wpisz ten kod na telefonie na stronie <b className="text-white">/skaner</b>, potem zeskanuj kartę menedżera</div>
              <div className="mt-3 flex items-center justify-center gap-1.5">
                {digits.map((d, i) => (
                  <span key={i} className="grid h-11 w-8 place-items-center rounded-xl bg-white/10 text-2xl font-extrabold tabular-nums">
                    {d}
                  </span>
                ))}
              </div>
              <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
                <span className="h-2 w-2 rounded-full bg-slate-400 anim-pulse" /> Czekam na skaner…
              </div>
              <div className="mt-2 text-xs text-slate-400">Skaner połączył się jednorazowo. Po tej czynności się odłączy.</div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 p-3">
              <Btn variant="dark" className="w-full" onClick={onStartOneTimeScanner}>
                <ScanBarcode className="h-5 w-5" /> Podłącz skaner (jednorazowo)
              </Btn>
              <p className="mt-2 text-xs text-slate-500">
                Skaner połączy się tylko na tę jedną czynność. Po jej zakończeniu skaner się odłączy – przy następnym kasowaniu podłączysz go znowu.
              </p>
            </div>
          )
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 p-3">
            <Btn variant="dark" className="w-full" onClick={onOpenScanner}>
              <ScanBarcode className="h-5 w-5" /> Podłącz skaner
            </Btn>
            <p className="mt-2 text-xs text-slate-500">
              Skaner zostanie połączony na stałe (zielona kropka przy ikonce skanera), dopóki go nie odłączysz.
            </p>
          </div>
        )}

        <Btn variant="secondary" onClick={onCamera}>
          <Camera className="h-5 w-5" /> Skanuj kamerą urządzenia
        </Btn>

        <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
          <span className="h-px flex-1 bg-slate-200" /> albo wpisz kod ręcznie <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={manual} className="flex flex-col gap-3">
          <Field label="Kod z karty menedżera lub właściciela (9 cyfr)" hint="Kod jest na wydruku karty (zakładka Karty) i w zakładce Pracownicy.">
            <Input
              inputMode="numeric"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 9));
                setError("");
              }}
              placeholder="np. 812345678"
              autoFocus
              className="text-center font-mono text-xl font-bold tracking-[0.25em]"
            />
          </Field>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Anuluj
            </Btn>
            <Btn type="submit" disabled={code.replace(/\D/g, "").length < 6}>
              <KeyRound className="h-4 w-4" /> Podnieś uprawnienia
            </Btn>
          </div>
        </form>
      </div>
    </Modal>
  );
}

/* ------------------------------ PUNKTY KLIENTA ------------------------------ */

export function PointsModal({
  customer,
  onSave,
  onClose,
}: {
  customer: Customer;
  onSave: (newPoints: number) => Promise<void>;
  onClose: () => void;
}) {
  const [value, setValue] = useState(String(customer.points).replace(".", ","));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = Number(value.replace(",", "."));
  const valid = value.trim() !== "" && Number.isFinite(parsed) && parsed >= 0;

  function bump(delta: number) {
    const base = Number.isFinite(parsed) && value.trim() !== "" ? parsed : customer.points;
    const next = Math.max(0, Math.round((base + delta) * 100) / 100);
    setValue(String(next).replace(".", ","));
    setError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) {
      setError("Podaj poprawną liczbę punktów (0 lub więcej).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(Math.round(parsed * 100) / 100);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać punktów.");
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Punkty klienta"
      subtitle={`${customer.firstName} ${customer.lastName} · karta ${customer.number}`}
      size="sm"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
          Obecne saldo: <b>{fmtPoints(customer.points)}</b> (1 punkt = 1 zł rabatu).
        </div>
        <Field label="Nowe saldo punktów" hint="Wpisz nową liczbę punktów albo użyj przycisków poniżej.">
          <Input
            inputMode="decimal"
            value={value}
            disabled={busy}
            onChange={(e) => {
              setValue(e.target.value.replace(/[^\d.,]/g, ""));
              setError("");
            }}
            placeholder="np. 25,50"
            autoFocus
            className="h-14 text-center text-2xl font-bold"
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          {[1, 5, 10].map((n) => (
            <button
              key={`+${n}`}
              type="button"
              disabled={busy}
              onClick={() => bump(n)}
              className="h-10 cursor-pointer rounded-xl bg-emerald-50 px-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              +{n} pkt
            </button>
          ))}
          {[1, 5, 10].map((n) => (
            <button
              key={`-${n}`}
              type="button"
              disabled={busy}
              onClick={() => bump(-n)}
              className="h-10 cursor-pointer rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-200 disabled:opacity-50"
            >
              −{n} pkt
            </button>
          ))}
        </div>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex justify-end gap-2">
          <Btn type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Anuluj
          </Btn>
          <Btn type="submit" disabled={busy || !valid}>
            {busy ? <Spinner /> : <Coins className="h-4 w-4" />} Zapisz punkty
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------ ZWROT PO ZAPŁACIE I PUNKTY NA EKRANIE PARAGONU ------------------------------ */

export function ReceiptActionsPanel({
  receipt,
  customer,
  canAct,
  elevatedName,
  onManagerLogin,
  onRefund,
  onEditPoints,
}: {
  receipt: Receipt;
  customer: Customer | null;
  canAct: boolean;
  elevatedName: string | null;
  onManagerLogin: () => void;
  onRefund: (picks: Record<number, number>, method: "points" | "cash") => Promise<void>;
  onEditPoints: () => void;
}) {
  const [pick, setPick] = useState<Record<number, number>>({});
  const [method, setMethod] = useState<"points" | "cash">(receipt.customerId ? "points" : "cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  // Zmiana paragonu albo zapisany zwrot czyści wybór.
  useEffect(() => {
    setPick({});
    setError("");
    setInfo("");
    setMethod(receipt.customerId ? "points" : "cash");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.id, receipt.refundedTotal]);

  if (!canAct) {
    return (
      <div className="w-full rounded-2xl border border-violet-200 bg-violet-50 p-4 text-left">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-violet-700" />
          <div className="min-w-0 flex-1 text-sm text-violet-900">
            <b>Zwrot po zapłacie i zmiana punktów klienta</b> wymagają karty menedżera lub właściciela. Zeskanuj kartę (skanerem albo kamerą) lub wpisz kod ręcznie – uprawnienia zadziałają tylko na tym paragonie.
            <div className="mt-3">
              <Btn variant="dark" onClick={onManagerLogin}>
                <KeyRound className="h-4 w-4" /> Logowanie menedżera
              </Btn>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const items = receipt.items.map((it, index) => ({ it, index, max: refundableQty(it) }));
  const remainingCount = items.filter((x) => x.max > 0).length;
  const refundCalc = useMemo(() => computeReceiptRefund(receipt, pick), [receipt, pick]);
  const selected = refundCalc.lines;
  const refundAmount = refundCalc.total;
  const valueByIndex = new Map(selected.map((s) => [s.index, s.amount]));

  function setQty(index: number, qty: number) {
    const max = refundableQty(receipt.items[index]);
    const q = Math.max(0, Math.min(max, qty));
    setPick((p) => {
      const next = { ...p };
      if (q <= 0) delete next[index];
      else next[index] = q;
      return next;
    });
    setInfo("");
  }

  function selectAll() {
    const all: Record<number, number> = {};
    receipt.items.forEach((it, i) => {
      const m = refundableQty(it);
      if (m > 0) all[i] = m;
    });
    setPick(all);
    setInfo("");
  }

  async function doRefund() {
    if (selected.length === 0 || busy) return;
    setBusy(true);
    setError("");
    setInfo("");
    const amountSnapshot = refundAmount;
    try {
      await onRefund(pick, method);
      setPick({});
      setInfo(`Zwrócono ${fmtPln(amountSnapshot)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać zwrotu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-3 text-left">
      {elevatedName ? (
        <div className="flex items-center gap-2 rounded-2xl bg-violet-50 px-4 py-2.5 text-sm font-semibold text-violet-900 ring-1 ring-violet-200">
          <ShieldCheck className="h-4 w-4" /> Uprawnienia: {elevatedName} – aktywne tylko dla tego paragonu.
        </div>
      ) : null}

      {/* Zwrot */}
      <div className="rounded-2xl border border-slate-200 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <RotateCcw className="h-5 w-5 text-emerald-600" /> Zwrot z tego paragonu
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" variant="secondary" onClick={selectAll} disabled={remainingCount === 0 || busy}>
              Cały paragon
            </Btn>
            <Btn size="sm" variant="ghost" onClick={() => setPick({})} disabled={selected.length === 0 || busy}>
              Wyczyść
            </Btn>
          </div>
        </div>
        {receipt.discountTotal > 0 ? (
          <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-snug text-amber-900 ring-1 ring-amber-200/70">
            Paragon ma rabat <b>{fmtPln(receipt.discountTotal)}</b>. Kwota zwrotu liczona jest od kwoty zapłaconej po rabatach (promocje artykułowe, karta, próg kwotowy,
            rabaty ręczne). Zwrot całego paragonu oddaje dokładnie sumę zapłaconą.
          </div>
        ) : null}

        {remainingCount === 0 ? (
          <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Cały paragon został już zwrócony.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map(({ it, index, max }) => {
              const qty = pick[index] ?? 0;
              const disabled = max <= 0;
              const value = qty > 0 ? valueByIndex.get(index) ?? 0 : 0;
              return (
                <li key={index} className={cx("flex flex-wrap items-center gap-3 py-2.5", disabled && "opacity-45")}>
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="truncate text-sm font-semibold text-slate-900">{it.name}</div>
                    <div className="text-xs text-slate-500">
                      kupiono {fmtQty(it.qty, it.byWeight)} · zapłacono po rabatach {fmtPln(it.paidTotal)}
                      {it.refundedQty > 0 ? ` · zwrócono ${fmtQty(it.refundedQty, it.byWeight)}` : ""}
                    </div>
                  </div>
                  {disabled ? (
                    <span className="text-xs font-semibold text-slate-400">zwrócone</span>
                  ) : it.byWeight ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-500">kg (max {String(max).replace(".", ",")})</span>
                      <Input
                        inputMode="decimal"
                        value={qty > 0 ? String(qty).replace(".", ",") : ""}
                        onChange={(e) => {
                          const v = Math.round((Number(e.target.value.replace(",", ".")) || 0) * 1000) / 1000;
                          setQty(index, v);
                        }}
                        placeholder="0"
                        className="h-10 w-20 text-center font-bold"
                      />
                      <Btn size="sm" variant="secondary" onClick={() => setQty(index, max)}>
                        całość
                      </Btn>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5">
                      <button onClick={() => setQty(index, qty - 1)} disabled={qty <= 0} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-30" aria-label="Mniej">
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-8 text-center text-sm font-extrabold tabular-nums text-slate-900">{qty}</span>
                      <button onClick={() => setQty(index, qty + 1)} disabled={qty >= max} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-emerald-700 hover:bg-white disabled:opacity-30" aria-label="Więcej">
                        <Plus className="h-4 w-4" />
                      </button>
                      <button onClick={() => setQty(index, max)} className="h-8 cursor-pointer rounded-lg px-2.5 text-xs font-bold text-slate-600 hover:bg-white">
                        max {max}
                      </button>
                    </div>
                  )}
                  <div className="w-20 shrink-0 text-right text-sm font-extrabold tabular-nums text-slate-900">
                    {qty > 0 ? fmtPln(value) : <span className="text-slate-300">—</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMethod("points")}
            disabled={!receipt.customerId || busy}
            className={cx(
              "flex cursor-pointer items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-45",
              method === "points" ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
            )}
          >
            <Coins className="h-4 w-4" /> Punkty na kartę klienta
          </button>
          <button
            type="button"
            onClick={() => setMethod("cash")}
            disabled={busy}
            className={cx(
              "flex cursor-pointer items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left text-sm font-bold transition disabled:opacity-45",
              method === "cash" ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
            )}
          >
            <RotateCcw className="h-4 w-4" /> Gotówka z kasy
          </button>
        </div>
        {!receipt.customerId ? (
          <p className="mt-2 text-xs text-slate-500">Paragon bez klienta – zwrot tylko w gotówce.</p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white">
          <div className="text-sm text-slate-300">
            Kwota zwrotu <span className="text-xs font-normal text-slate-400">(po rabatach{refundCalc.wholeReceipt ? ", cały paragon" : ""})</span>{" "}
            <span className="ml-2 text-2xl font-extrabold tabular-nums text-white">{fmtPln(refundAmount)}</span>
          </div>
          <Btn variant="amber" onClick={() => void doRefund()} disabled={busy || selected.length === 0 || refundAmount <= 0}>
            {busy ? <Spinner /> : <RotateCcw className="h-4 w-4" />} Wykonaj zwrot
          </Btn>
        </div>
        {error ? <div className="mt-2"><Alert tone="error">{error}</Alert></div> : null}
        {info ? <div className="mt-2"><Alert tone="success">{info}</Alert></div> : null}
      </div>

      {/* Punkty klienta */}
      {receipt.customerId ? (
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <UserRound className="h-5 w-5 text-emerald-600" /> Punkty klienta
              </div>
              <div className="text-sm text-slate-600">
                {customer ? (
                  <>
                    {customer.firstName} {customer.lastName} · saldo <b>{fmtPoints(customer.points)}</b>
                  </>
                ) : (
                  "Nie znaleziono klienta w bazie."
                )}
              </div>
            </div>
            <Btn variant="secondary" onClick={onEditPoints} disabled={!customer || busy}>
              <Coins className="h-4 w-4" /> Zmień punkty klienta
            </Btn>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">Ten paragon nie ma klienta – punktów nie można zmienić.</div>
      )}
    </div>
  );
}
