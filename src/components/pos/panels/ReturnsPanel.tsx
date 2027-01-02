"use client";

// Zwroty (menedżer, właściciel): znalezienie paragonu, wybór pozycji i ilości, zwrot w punktach lub gotówce.
import {
  Banknote,
  Camera,
  CheckCircle2,
  Coins,
  Minus,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  UserRound,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { CameraModal } from "@/components/CameraModal";
import { Alert, Badge, Btn, Card, EmptyState, Input, cx } from "@/components/ui";
import { postKasaSale } from "@/lib/kasa-sale-client";
import { canRefundReceipt, computeReceiptRefund, refundableQty, roundQty } from "@/lib/cart";
import { newId } from "@/lib/ids";
import { fmtDateTime, fmtPln, fmtPoints, fmtQty, round2 } from "@/lib/money";
import type { Customer, Receipt, Refund, RefundItem } from "@/lib/types";
import type { PosCtx } from "../ctx";

type Method = "points" | "cash" | "bank" | "cardpay";

interface DoneInfo {
  amount: number;
  method: Method;
  receiptNumber: string;
  points: number;
}

export function ReturnsPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, receipts, setReceipts, refunds, setRefunds, customers, setCustomers, toast } = pos;

  const [mode, setMode] = useState<"number" | "card">("number");
  const [numberInput, setNumberInput] = useState("");
  const [cardInput, setCardInput] = useState("");
  const [foundCustomer, setFoundCustomer] = useState<Customer | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<number, number>>({});
  const [method, setMethod] = useState<Method>("points");
  const [cardpayEligible, setCardpayEligible] = useState(false);
  const refundOperationRef = useRef<{ key: string; operation: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<DoneInfo | null>(null);
  const [camFor, setCamFor] = useState<"number" | "card" | null>(null);

  const receipt = receipts.find((r) => r.id === selectedId) ?? null;
  const customer = receipt?.customerId ? customers.find((c) => c.id === receipt.customerId) ?? null : null;

  const customerReceipts = useMemo(() => {
    if (!foundCustomer) return [];
    return receipts
      .filter((r) => r.customerId === foundCustomer.id && canRefundReceipt(r))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [receipts, foundCustomer]);

  function selectReceipt(r: Receipt) {
    setSelectedId(r.id);
    setPick({});
    setCardpayEligible(false);
    refundOperationRef.current = null;
    if (r.payment === "bank") setMethod("bank");
    else setMethod(r.customerId ? "points" : "cash");
    setError("");
    setDone(null);
    if (r.payment === "card") {
      void postKasaSale<{ cardpay: boolean }>({ action: "cardpay-info", receiptId: r.id })
        .then((info) => {
          setCardpayEligible(Boolean(info.cardpay));
          if (info.cardpay) setMethod("cardpay");
        })
        .catch(() => setCardpayEligible(false));
    }
  }

  function findByNumber(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone(null);
    const q = numberInput.trim().toLowerCase().replace(/\s/g, "");
    if (!q) return;
    const digits = q.split("/")[0];
    const counter = digits.replace(/^0+/, "") || "0";
    const matches = receipts.filter((r) => {
      const n = r.number.toLowerCase();
      if (n === q) return true;
      if (q.includes("/")) return n.includes(q);
      const rc = String(Number(r.number.split("/")[0]));
      return rc === counter;
    });
    matches.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const found = matches[0];
    if (!found) {
      setError(`Nie znaleziono paragonu o numerze „${numberInput.trim()}”.`);
      return;
    }
    if (!canRefundReceipt(found)) {
      setError(`Paragon ${found.number} został już w całości zwrócony.`);
      return;
    }
    selectReceipt(found);
  }

  function findByCard(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone(null);
    const n = cardInput.replace(/\D/g, "");
    if (!n) return;
    const c = customers.find((x) => x.number === n);
    if (!c) {
      setError("Nie znaleziono klienta o tym numerze karty.");
      return;
    }
    setFoundCustomer(c);
    setSelectedId(null);
    setPick({});
  }

  /* ---------- wybór pozycji ---------- */
  function setQty(index: number, qty: number) {
    if (!receipt) return;
    const max = refundableQty(receipt.items[index]);
    const q = Math.max(0, Math.min(max, qty));
    setPick((p) => {
      const next = { ...p };
      if (q <= 0) delete next[index];
      else next[index] = q;
      return next;
    });
  }

  function selectAll() {
    if (!receipt) return;
    const all: Record<number, number> = {};
    receipt.items.forEach((it, i) => {
      const m = refundableQty(it);
      if (m > 0) all[i] = m;
    });
    setPick(all);
  }

  const refundCalc = useMemo(
    () => (receipt ? computeReceiptRefund(receipt, pick) : { lines: [], total: 0, wholeReceipt: false }),
    [pick, receipt],
  );
  const selected = refundCalc.lines;
  const refundAmount = refundCalc.total;
  const valueByIndex = useMemo(() => new Map(selected.map((s) => [s.index, s.amount])), [selected]);
  const pointsAfter = customer && method === "points" ? round2(customer.points + refundAmount / 100) : null;

  async function doRefund() {
    if (!receipt || selected.length === 0) return;
    if (method === "points" && !receipt.customerId) {
      setError("Zwrot w punktach jest możliwy tylko dla paragonu z kartą klienta.");
      return;
    }
    if (method === "cardpay") {
      setBusy(true);
      setError("");
      try {
        const picks: Record<string, number> = {};
        selected.forEach((s) => { picks[String(s.index)] = s.qty; });
        const key = JSON.stringify({ receiptId: receipt.id, picks, method });
        const operation = refundOperationRef.current?.key === key ? refundOperationRef.current.operation : crypto.randomUUID();
        refundOperationRef.current = { key, operation };
        const result = await postKasaSale<{ receipt: Receipt; refund: Refund }>({
          action: "cardpay-refund", operation, receiptId: receipt.id, picks,
        });
        refundOperationRef.current = null;
        setRefunds((l) => [result.refund, ...l]);
        setReceipts((l) => l.map((r) => (r.id === result.receipt.id ? result.receipt : r)));
        setDone({ amount: result.refund.amount, method, receiptNumber: receipt.number, points: 0 });
        setSelectedId(null);
        setPick({});
        setCardpayEligible(false);
        setNumberInput("");
        setCardInput("");
        toast(`Zwrot ${fmtPln(result.refund.amount)} zapisany.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Nie udało się zapisać zwrotu CardPay.");
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setError("");
    try {
      const now = new Date().toISOString();
      const items: RefundItem[] = selected.map((s) => ({
        productId: s.item.productId,
        name: s.item.name,
        qty: s.qty,
        byWeight: s.item.byWeight,
        amount: s.amount,
      }));
      const refund: Refund = {
        id: newId("ref"),
        storeId: store.id,
        receiptId: receipt.id,
        receiptNumber: receipt.number,
        createdAt: now,
        staffId: staff.id,
        staffName: staff.name,
        customerId: receipt.customerId,
        customerName: receipt.customerName,
        items,
        amount: refundAmount,
        method,
      };
      const pickedByIndex = new Map(selected.map((s) => [s.index, s.qty]));
      const itemsAfter = receipt.items.map((it, i) => {
        const q = pickedByIndex.get(i);
        return q ? { ...it, refundedQty: roundQty((it.refundedQty || 0) + q) } : it;
      });
      const receiptAfter: Receipt = { ...receipt, items: itemsAfter, refundedTotal: receipt.refundedTotal + refundAmount };
      const customerAfter: Customer | null =
        method === "points" && customer ? { ...customer, points: round2(customer.points + refundAmount / 100) } : null;

      if (method === "bank" && customer?.bankLinked) {
        const { bankRefundLoyalty } = await import("@/lib/bank-integration");
        await bankRefundLoyalty({ loyaltyCardNumber: customer.number, amount: refundAmount, title: "Zwrot w sklepie", receiptId: receipt.id });
      }
      await backend.saveRefund(refund);
      await backend.saveReceipt(receiptAfter);
      if (customerAfter) await backend.saveCustomer(customerAfter);

      setRefunds((l) => [refund, ...l]);
      setReceipts((l) => l.map((r) => (r.id === receiptAfter.id ? receiptAfter : r)));
      if (customerAfter) setCustomers((l) => l.map((c) => (c.id === customerAfter.id ? customerAfter : c)));
      setDone({ amount: refundAmount, method, receiptNumber: receipt.number, points: method === "points" ? refundAmount / 100 : 0 });
      setSelectedId(null);
      setPick({});
      if (foundCustomer) setFoundCustomer(customerAfter && foundCustomer.id === customerAfter.id ? customerAfter : foundCustomer);
      setNumberInput("");
      setCardInput("");
      toast(`Zwrot ${fmtPln(refundAmount)} zapisany.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać zwrotu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <RotateCcw className="h-6 w-6 text-emerald-600" /> Zwroty
        </h1>
        <p className="text-sm text-slate-500">Znajdź paragon, wybierz pozycje do zwrotu i sposób wypłaty.</p>
      </div>

      {done ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            <div>
              <div className="text-lg font-extrabold text-emerald-900">
                Zwrócono {fmtPln(done.amount)} z paragonu nr {done.receiptNumber}
              </div>
              <div className="text-sm text-emerald-800">
                {done.method === "points" ? `Na kartę klienta wróciło ${fmtPoints(done.points)}.` : done.method === "cardpay" ? "Zwrot CardPay wysłany na pierwotny rachunek." : "Wypłacono gotówkę z kasy."}
              </div>
            </div>
          </div>
          <Btn variant="secondary" onClick={() => setDone(null)}>
            Nowy zwrot
          </Btn>
        </Card>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {!receipt ? (
        <Card className="p-5">
          <div className="mb-4 flex rounded-2xl bg-slate-100 p-1 sm:w-fit">
            {(
              [
                { id: "number", label: "Numer paragonu", icon: ReceiptText },
                { id: "card", label: "Karta klienta", icon: UserRound },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setMode(t.id);
                  setError("");
                }}
                className={cx(
                  "flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition sm:flex-none",
                  mode === t.id ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600",
                )}
              >
                <t.icon className="h-4 w-4" /> {t.label}
              </button>
            ))}
          </div>

          {mode === "number" ? (
            <form onSubmit={findByNumber} className="flex flex-wrap gap-2">
              <Input
                value={numberInput}
                onChange={(e) => setNumberInput(e.target.value)}
                placeholder="np. 0042/12/2026 albo 42"
                className="max-w-xs font-mono"
              />
              <Btn type="submit" disabled={!numberInput.trim()}>
                <Search className="h-4 w-4" /> Znajdź paragon
              </Btn>
              <Btn type="button" variant="secondary" onClick={() => setCamFor("number")} title="Zeskanuj kod paragonu kamerą">
                <Camera className="h-4 w-4" /> Skanuj
              </Btn>
              <p className="w-full text-xs text-slate-500">
                Numer paragonu jest na wydruku („Nr 0042/12/2026”). Wystarczy wpisać samą liczbę, np. 42.
              </p>
            </form>
          ) : (
            <>
              <form onSubmit={findByCard} className="flex flex-wrap gap-2">
                <Input
                  inputMode="numeric"
                  value={cardInput}
                  onChange={(e) => setCardInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="Numer karty klienta (ciąg cyfr)"
                  className="max-w-xs font-mono"
                />
                <Btn type="submit" disabled={!cardInput}>
                  <Search className="h-4 w-4" /> Pokaż paragony
                </Btn>
                <Btn type="button" variant="secondary" onClick={() => setCamFor("card")} title="Zeskanuj kod kreskowy karty kamerą">
                  <Camera className="h-4 w-4" /> Skanuj kartę
                </Btn>
              </form>

              {foundCustomer ? (
                <div className="mt-4">
                  <div className="mb-2 text-sm text-slate-600">
                    Klient: <b className="text-slate-900">{foundCustomer.firstName} {foundCustomer.lastName}</b> · nr{" "}
                    <span className="font-mono">{foundCustomer.number}</span> · saldo <b>{fmtPoints(foundCustomer.points)}</b>
                  </div>
                  {customerReceipts.length === 0 ? (
                    <EmptyState icon={<ReceiptText className="h-9 w-9" />} title="Brak paragonów do zwrotu" text="Ten klient nie ma paragonów, z których można jeszcze coś zwrócić." />
                  ) : (
                    <div className="grid gap-2">
                      {customerReceipts.map((r) => (
                        <button
                          key={r.id}
                          onClick={() => selectReceipt(r)}
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40"
                        >
                          <div>
                            <div className="font-mono font-bold text-slate-900">Nr {r.number}</div>
                            <div className="text-xs text-slate-500">
                              {fmtDateTime(r.createdAt)} · {r.items.length} poz. · {r.payment === "cash" ? "gotówka" : "karta"}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-extrabold tabular-nums text-slate-900">{fmtPln(r.total - r.refundedTotal)}</div>
                            <div className="text-xs text-slate-500">
                              {r.refundedTotal > 0 ? `zwrócono już ${fmtPln(r.refundedTotal)}` : "do zwrotu"}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-lg font-extrabold text-slate-900">Paragon nr {receipt.number}</span>
                  {receipt.refundedTotal > 0 ? <Badge color="rose">zwrócono już {fmtPln(receipt.refundedTotal)}</Badge> : null}
                  {receipt.discountTotal > 0 ? <Badge color="amber">rabat {fmtPln(receipt.discountTotal)}</Badge> : null}
                </div>
                <div className="text-sm text-slate-500">
                  {fmtDateTime(receipt.createdAt)} · kasjer {receipt.staffName} · {receipt.payment === "cash" ? "gotówka" : "karta"} ·{" "}
                  {fmtPln(receipt.total)}
                </div>
                {receipt.customerName ? (
                  <div className="mt-1 text-sm text-emerald-800">
                    Klient: <b>{receipt.customerName}</b> <span className="font-mono text-xs">({receipt.customerNumber})</span>
                    {customer ? <> · saldo {fmtPoints(customer.points)}</> : null}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-slate-500">Paragon bez karty klienta – zwrot tylko w gotówce.</div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn size="sm" variant="secondary" onClick={selectAll}>
                  Zaznacz wszystko do zwrotu
                </Btn>
                <Btn size="sm" variant="secondary" onClick={() => { setSelectedId(null); setPick({}); }}>
                  Inny paragon
                </Btn>
                <Btn size="sm" variant="secondary" onClick={() => setSelectedId(null)}>
                  Szukaj od nowa
                </Btn>
              </div>
            </div>

            {receipt.discountTotal > 0 ? (
              <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-snug text-amber-900 ring-1 ring-amber-200/70">
                Ten paragon ma rabat <b>{fmtPln(receipt.discountTotal)}</b>. Kwota zwrotu liczona jest od kwoty zapłaconej po rabatach (promocje artykułowe, karta, próg kwotowy,
                rabaty ręczne). Zwrot całego paragonu oddaje dokładnie sumę zapłaconą.
              </div>
            ) : null}

            <ul className="mt-4 divide-y divide-slate-100">
              {receipt.items.map((it, i) => {
                const max = refundableQty(it);
                const qty = pick[i] ?? 0;
                const disabled = max <= 0;
                const value = qty > 0 ? valueByIndex.get(i) ?? 0 : 0;
                return (
                  <li key={i} className={cx("flex flex-wrap items-center gap-3 py-3", disabled && "opacity-45")}>
                    <div className="min-w-0 flex-1 basis-52">
                      <div className="font-semibold text-slate-900">{it.name}</div>
                      <div className="text-xs text-slate-500">
                        kupiono {fmtQty(it.qty, it.byWeight)} po {fmtPln(it.unitPrice)}
                        {it.byWeight ? " / kg" : ""} · zapłacono po rabatach {fmtPln(it.paidTotal)}
                        {it.refundedQty > 0 ? ` · zwrócono ${fmtQty(it.refundedQty, it.byWeight)}` : ""}
                      </div>
                    </div>

                    {disabled ? (
                      <Badge color="slate">w całości zwrócone</Badge>
                    ) : it.byWeight ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500">ile kg (max {String(max).replace(".", ",")})</span>
                        <Input
                          inputMode="decimal"
                          value={qty > 0 ? String(qty).replace(".", ",") : ""}
                          onChange={(e) => {
                            const v = Math.round((Number(e.target.value.replace(",", ".")) || 0) * 1000) / 1000;
                            setQty(i, v);
                          }}
                          placeholder="0"
                          className="h-10 w-24 text-center font-bold"
                        />
                        <Btn size="sm" variant="secondary" onClick={() => setQty(i, max)}>
                          całość
                        </Btn>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5">
                        <button onClick={() => setQty(i, qty - 1)} disabled={qty <= 0} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-30" aria-label="Mniej">
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-9 text-center text-base font-extrabold tabular-nums text-slate-900">{qty}</span>
                        <button onClick={() => setQty(i, qty + 1)} disabled={qty >= max} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-emerald-700 hover:bg-white disabled:opacity-30" aria-label="Więcej">
                          <Plus className="h-4 w-4" />
                        </button>
                        <button onClick={() => setQty(i, max)} className="h-9 cursor-pointer rounded-lg px-3 text-xs font-bold text-slate-600 hover:bg-white">
                          max {max}
                        </button>
                      </div>
                    )}

                    <div className="w-24 shrink-0 text-right text-[15px] font-extrabold tabular-nums text-slate-900">
                      {qty > 0 ? fmtPln(value) : <span className="text-slate-300">—</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <div className="mb-2 text-sm font-semibold text-slate-700">Sposób zwrotu</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    onClick={() => setMethod("points")}
                    disabled={!receipt.customerId}
                    className={cx(
                      "flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-45",
                      method === "points" ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300",
                    )}
                  >
                    <Coins className={cx("mt-0.5 h-6 w-6", method === "points" ? "text-emerald-700" : "text-slate-400")} />
                    <span>
                      <span className="block font-bold text-slate-900">Punkty na konto (domyślnie)</span>
                      <span className="text-xs text-slate-500">
                        100% wartości zwrotu wraca jako punkty na kartę klienta. 1 zł = 1 punkt. Tylko paragon z klientem.
                      </span>
                    </span>
                  </button>
                  <button
                    onClick={() => setMethod("cash")}
                    className={cx(
                      "flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 text-left transition",
                      method === "cash" ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300",
                    )}
                  >
                    <Banknote className={cx("mt-0.5 h-6 w-6", method === "cash" ? "text-emerald-700" : "text-slate-400")} />
                    <span>
                      <span className="block font-bold text-slate-900">Gotówka z kasy</span>
                      <span className="text-xs text-slate-500">Menedżer wydaje gotówkę. Kwota pomniejsza stan kasy i sprzedaż w raportach.</span>
                    </span>
                  </button>
                  {customer?.bankLinked ? (
                    <button
                      onClick={() => setMethod("bank")}
                      className={cx(
                        "flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 text-left transition",
                        method === "bank" ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300",
                      )}
                    >
                      <Banknote className={cx("mt-0.5 h-6 w-6", method === "bank" ? "text-emerald-700" : "text-slate-400")} />
                      <span>
                        <span className="block font-bold text-slate-900">Zwrot na powiązane konto bankowe</span>
                        <span className="text-xs text-slate-500">Kwota wraca na konto bankowe powiązane z kartą lojalnościową.</span>
                      </span>
                    </button>
                  ) : null}
                  {cardpayEligible ? (
                    <button
                      onClick={() => setMethod("cardpay")}
                      className={cx(
                        "flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 text-left transition",
                        method === "cardpay" ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300",
                      )}
                    >
                      <Banknote className={cx("mt-0.5 h-6 w-6", method === "cardpay" ? "text-emerald-700" : "text-slate-400")} />
                      <span>
                        <span className="block font-bold text-slate-900">Na kartę (CardPay)</span>
                        <span className="text-xs text-slate-500">Zwrot z konta firmowego na pierwotny rachunek faktycznie obciążony przy tej sprzedaży.</span>
                      </span>
                    </button>
                  ) : null}
                </div>
                {!receipt.customerId ? (
                  <p className="mt-2 text-xs text-slate-500">Ten paragon nie ma klienta, więc dostępny jest tylko zwrot w gotówce.</p>
                ) : null}
              </div>

              <div className="flex flex-col gap-3 rounded-2xl bg-slate-900 p-5 text-white">
                <div className="flex items-center justify-between text-sm text-slate-300">
                  <span>Wybrane pozycje</span>
                  <span>{selected.length}</span>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <span className="text-sm font-medium text-slate-300">
                    Kwota zwrotu <span className="block text-xs font-normal text-slate-400">po rabatach{refundCalc.wholeReceipt ? ", cały paragon" : ""}</span>
                  </span>
                  <span className="text-3xl font-extrabold tabular-nums">{fmtPln(refundAmount)}</span>
                </div>
                {method === "points" && customer ? (
                  <div className="rounded-xl bg-white/10 px-3 py-2 text-sm text-emerald-200">
                    +{fmtPoints(refundAmount / 100)} na kartę · saldo po zwrocie: <b>{fmtPoints(pointsAfter ?? customer.points)}</b>
                  </div>
                ) : null}
                {method === "cash" ? (
                  <div className="rounded-xl bg-white/10 px-3 py-2 text-sm text-amber-200">Wydaj z kasy: {fmtPln(refundAmount)}</div>
                ) : null}
                {method === "cardpay" ? (
                  <div className="rounded-xl bg-white/10 px-3 py-2 text-sm text-emerald-200">Zwrot CardPay na pierwotny rachunek: {fmtPln(refundAmount)}</div>
                ) : null}
                <Btn
                  variant="amber"
                  size="lg"
                  className="mt-1 w-full"
                  disabled={busy || selected.length === 0 || refundAmount <= 0}
                  onClick={doRefund}
                >
                  <RotateCcw className="h-5 w-5" /> Wykonaj zwrot {refundAmount > 0 ? fmtPln(refundAmount) : ""}
                </Btn>
              </div>
            </div>
          </Card>
        </>
      )}

      {/* Historia zwrotów */}
      <div>
        <h2 className="mb-2 text-lg font-extrabold text-slate-900">Historia zwrotów</h2>
        {refunds.length === 0 ? (
          <Card>
            <EmptyState icon={<RotateCcw className="h-9 w-9" />} title="Nie było jeszcze zwrotów" />
          </Card>
        ) : (
          <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/70">
            <ul className="divide-y divide-slate-100">
              {[...refunds]
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .slice(0, 100)
                .map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <div className="text-sm font-bold text-slate-900">
                        Paragon nr <span className="font-mono">{r.receiptNumber}</span>
                        {r.customerName ? <span className="font-normal text-slate-500"> · {r.customerName}</span> : null}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {r.items.map((it) => `${it.name} (${fmtQty(it.qty, it.byWeight)})`).join(", ")}
                      </div>
                    </div>
                    <div className="text-xs text-slate-500">
                      {fmtDateTime(r.createdAt)} · {r.staffName}
                    </div>
                    <Badge color={r.method === "points" ? "emerald" : "amber"}>{r.method === "points" ? "punkty" : r.method === "cardpay" ? "CardPay" : r.method === "bank" ? "bank" : "gotówka"}</Badge>
                    <div className="w-24 text-right font-extrabold tabular-nums text-slate-900">{fmtPln(r.amount)}</div>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>

      <CameraModal
        open={camFor !== null}
        onClose={() => setCamFor(null)}
        title={camFor === "card" ? "Zeskanuj kartę klienta" : "Zeskanuj kod paragonu"}
        onDetected={(code) => {
          const clean = code.replace(/\s/g, "");
          if (camFor === "card") {
            setMode("card");
            setCardInput(clean.replace(/\D/g, ""));
            const c = customers.find((x) => x.number === clean.replace(/\D/g, ""));
            if (c) {
              setFoundCustomer(c);
              setSelectedId(null);
            } else setError("Nie znaleziono klienta o tym numerze karty.");
          } else {
            setMode("number");
            setNumberInput(clean);
            const digits = clean.toLowerCase().split("/")[0].replace(/^0+/, "") || "0";
            const found = [...receipts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find((r) => String(Number(r.number.split("/")[0])) === digits);
            if (found && canRefundReceipt(found)) selectReceipt(found);
            else setError("Nie znaleziono paragonu dla zeskanowanego kodu.");
          }
          setCamFor(null);
        }}
      />
    </div>
  );
}
