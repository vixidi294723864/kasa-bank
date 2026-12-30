"use client";

// Okna pomocnicze sprzedaży: waga produktu, klient programu lojalnościowego, rabaty.
import { Check, Plus, Search, Trash2, UserPlus, Weight } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert, Badge, Btn, Field, Input, Modal, cx } from "@/components/ui";
import { appliedFromDiscount } from "@/lib/cart";
import { fmtPln, fmtPlnPlain, fmtPoints, parsePln, parseWeight } from "@/lib/money";
import { promoKindShort } from "@/lib/promotions";
import type { AppliedDiscount, Customer, Discount, Product, Promotion } from "@/lib/types";

/* ------------------------------ WAGA ------------------------------ */

export function WeightModal({
  product,
  onClose,
  onAdd,
}: {
  product: Product;
  onClose: () => void;
  onAdd: (kg: number) => void;
}) {
  const [value, setValue] = useState("");
  const kg = parseWeight(value);
  const price = kg ? Math.round(product.price * kg) : 0;
  const quick = [0.1, 0.25, 0.5, 0.75, 1, 1.5];

  return (
    <Modal open onClose={onClose} title="Produkt na wagę" subtitle={product.name} size="sm">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4">
          <img src={product.image} alt="" className="h-16 w-16 rounded-xl bg-white object-cover" />
          <div>
            <div className="font-bold text-slate-900">{product.name}</div>
            <div className="text-sm text-slate-600">
              Cena: <b>{fmtPln(product.price)}</b> / kg
            </div>
          </div>
        </div>

        <Field label="Waga w kilogramach">
          <Input
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ""))}
            placeholder="np. 0,35"
            autoFocus
            className="h-14 text-center text-2xl font-bold"
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button
              key={q}
              onClick={() => setValue(String(q).replace(".", ","))}
              className="h-11 cursor-pointer rounded-xl bg-slate-100 px-4 text-base font-bold text-slate-800 transition hover:bg-emerald-100 hover:text-emerald-800 active:scale-95"
            >
              {String(q).replace(".", ",")} kg
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-2xl bg-slate-900 px-5 py-4 text-white">
          <span className="flex items-center gap-2 text-sm font-medium text-slate-300">
            <Weight className="h-4 w-4" /> Do zapłaty za {kg ? `${String(kg).replace(".", ",")} kg` : "—"}
          </span>
          <span className="text-2xl font-extrabold">{fmtPln(price)}</span>
        </div>

        <div className="flex gap-2">
          <Btn variant="secondary" className="flex-1" onClick={onClose}>
            Anuluj
          </Btn>
          <Btn className="flex-[2]" size="lg" disabled={!kg} onClick={() => kg && onAdd(kg)}>
            <Plus className="h-5 w-5" /> Dodaj do paragonu
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------ KLIENT ------------------------------ */

function initials(c: Customer) {
  return `${c.firstName[0] ?? ""}${c.lastName[0] ?? ""}`.toUpperCase();
}

export function CustomerModal({
  customers,
  current,
  canBrowse,
  onSelect,
  onClear,
  onClose,
}: {
  customers: Customer[];
  current: Customer | null;
  canBrowse: boolean;
  onSelect: (c: Customer) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [number, setNumber] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const arr = customers.filter(
      (c) => !q || c.number.includes(q) || `${c.firstName} ${c.lastName}`.toLowerCase().includes(q),
    );
    return arr.sort((a, b) => a.lastName.localeCompare(b.lastName, "pl")).slice(0, 60);
  }, [customers, query]);

  function findByNumber(e: React.FormEvent) {
    e.preventDefault();
    const n = number.replace(/\D/g, "");
    if (!n) return;
    const found = customers.find((c) => c.number === n);
    if (!found) {
      setError("Nie znaleziono klienta o tym numerze. Sprawdź numer karty.");
      return;
    }
    onSelect(found);
  }

  return (
    <Modal open onClose={onClose} title="Klient programu lojalnościowego" subtitle="Wpisz numer karty albo zeskanuj kod kreskowy skanerem.">
      <div className="flex flex-col gap-4">
        {current ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 p-4">
            <div>
              <div className="text-sm text-emerald-700">Klient w tym paragonie</div>
              <div className="font-bold text-slate-900">
                {current.firstName} {current.lastName} <span className="font-mono text-sm font-medium text-slate-500">#{current.number}</span>
              </div>
              <div className="text-sm text-slate-600">Saldo: <b>{fmtPoints(current.points)}</b></div>
            </div>
            <Btn variant="secondary" size="sm" onClick={onClear}>
              Usuń z paragonu
            </Btn>
          </div>
        ) : null}

        <form onSubmit={findByNumber} className="flex gap-2">
          <Input
            inputMode="numeric"
            value={number}
            onChange={(e) => {
              setNumber(e.target.value.replace(/\D/g, "").slice(0, 16));
              setError("");
            }}
            placeholder="Numer identyfikatora (ciąg cyfr)"
            autoFocus
            className="font-mono"
          />
          <Btn type="submit" disabled={!number}>
            <UserPlus className="h-4 w-4" /> Dodaj
          </Btn>
        </form>
        {error ? <Alert tone="error">{error}</Alert> : null}

        {canBrowse ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj po nazwisku lub numerze" className="pl-10" />
            </div>
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
              {list.length === 0 ? <div className="p-5 text-center text-sm text-slate-500">Brak klientów.</div> : null}
              {list.map((c) => (
                <button
                  key={c.id}
                  onClick={() => onSelect(c)}
                  className={cx(
                    "flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-emerald-50",
                    current?.id === c.id && "bg-emerald-50",
                  )}
                >
                  <span className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                      {initials(c)}
                    </span>
                    <span>
                      <span className="block font-semibold text-slate-900">
                        {c.firstName} {c.lastName}
                      </span>
                      <span className="font-mono text-xs text-slate-500">{c.number}</span>
                    </span>
                  </span>
                  <Badge color="emerald">{fmtPoints(c.points)}</Badge>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500">
            Klienta można dodać tylko po numerze karty. Listę klientów można przeglądać jako menedżer lub właściciel, a także jako kasjer po zeskanowaniu karty menedżera
            („Logowanie menedżera”) – wtedy tylko na ten paragon.
          </p>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------ RABATY ------------------------------ */

export function DiscountModal({
  discounts,
  applied,
  subtotal,
  canCustom,
  promotions = [],
  disabledPromos,
  onTogglePromo,
  onApply,
  onRemove,
  onAddCustom,
  onClose,
}: {
  discounts: Discount[];
  applied: AppliedDiscount[];
  subtotal: number;
  canCustom: boolean;
  /** Aktywne promocje sklepu – można je wyłączyć tylko na ten paragon (menedżer, właściciel, podniesione uprawnienia). */
  promotions?: Promotion[];
  disabledPromos?: Set<string>;
  onTogglePromo?: (id: string) => void;
  onApply: (d: Discount) => void;
  onRemove: (key: string) => void;
  onAddCustom: (name: string, type: "percent" | "amount", value: number) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function addCustom(e: React.FormEvent) {
    e.preventDefault();
    if (type === "percent") {
      const v = Number(value.replace(",", "."));
      if (!Number.isFinite(v) || v <= 0 || v > 100) {
        setError("Podaj procent od 1 do 100.");
        return;
      }
      onAddCustom(`Rabat ${String(v).replace(".", ",")}%`, "percent", v);
    } else {
      const gr = parsePln(value);
      if (gr === null || gr <= 0) {
        setError("Podaj poprawną kwotę rabatu, np. 5,00.");
        return;
      }
      onAddCustom(`Rabat ${fmtPlnPlain(gr)} zł`, "amount", gr);
    }
    setValue("");
    setError("");
  }

  return (
    <Modal open onClose={onClose} title="Rabaty i promocje" subtitle={`Wartość koszyka przed rabatami: ${fmtPln(subtotal)}`}>
      <div className="flex flex-col gap-5">
        {canCustom && promotions.length > 0 && onTogglePromo ? (
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-700">Promocje sklepu – tylko ten paragon</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {promotions.map((p) => {
                const off = disabledPromos?.has(p.id) ?? false;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onTogglePromo(p.id)}
                    className={cx(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-3 text-left transition active:scale-[0.98]",
                      off ? "border-slate-200 bg-slate-50" : "border-violet-400 bg-violet-50",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-slate-900">{p.name}</span>
                      <span className="text-xs font-medium text-slate-500">
                        {promoKindShort(p.kind)} · {off ? "wyłączona dla tego paragonu" : "nalicza się"}
                      </span>
                    </span>
                    <span
                      className={cx(
                        "grid h-8 w-8 shrink-0 place-items-center rounded-full text-white",
                        off ? "bg-slate-300" : "bg-violet-600",
                      )}
                    >
                      {off ? <Plus className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Zmiana działa tylko na ten paragon – promocje w sklepie zostają bez zmian.
            </p>
          </div>
        ) : null}
        {applied.length > 0 ? (
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-700">Naliczone rabaty</div>
            <div className="flex flex-wrap gap-2">
              {applied.map((a) => (
                <span key={a.key} className="inline-flex items-center gap-2 rounded-full bg-amber-100 py-1 pl-3 pr-1 text-sm font-semibold text-amber-900">
                  {a.name}
                  <button
                    onClick={() => onRemove(a.key)}
                    className="grid h-6 w-6 cursor-pointer place-items-center rounded-full hover:bg-amber-200"
                    aria-label={`Usuń rabat ${a.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div>
          <div className="mb-2 text-sm font-semibold text-slate-700">Rabaty sklepu (kategoria „Rabaty”)</div>
          {discounts.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">Sklep nie ma jeszcze zdefiniowanych rabatów.</div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {discounts.map((d) => {
                const active = applied.some((a) => a.key === d.id);
                return (
                  <button
                    key={d.id}
                    onClick={() => (active ? onRemove(d.id) : onApply(d))}
                    className={cx(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-3.5 text-left transition active:scale-[0.98]",
                      active ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40",
                    )}
                  >
                    <span>
                      <span className="block font-bold text-slate-900">{d.name}</span>
                      <span className="text-xs font-medium text-slate-500">
                        {d.type === "percent" ? `rabat ${d.value}%` : `rabat ${fmtPln(d.value)}`}
                      </span>
                    </span>
                    {active ? (
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                        <Check className="h-4 w-4" />
                      </span>
                    ) : (
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500">
                        <Plus className="h-4 w-4" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {canCustom ? (
          <form onSubmit={addCustom} className="rounded-2xl border border-dashed border-slate-300 p-4">
            <div className="mb-3 text-sm font-semibold text-slate-700">Rabat niestandardowy (menedżer, właściciel albo podniesione uprawnienia – tylko ten paragon)</div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex rounded-xl bg-slate-100 p-1">
                {(["percent", "amount"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={cx(
                      "h-10 cursor-pointer rounded-lg px-4 text-sm font-bold transition",
                      type === t ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600",
                    )}
                  >
                    {t === "percent" ? "Procent" : "Kwota"}
                  </button>
                ))}
              </div>
              <Input
                inputMode="decimal"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value.replace(/[^\d.,]/g, ""));
                  setError("");
                }}
                placeholder={type === "percent" ? "np. 15" : "np. 5,00"}
                className="max-w-[160px]"
              />
              <Btn type="submit" disabled={!value}>
                <Plus className="h-4 w-4" /> Dodaj rabat
              </Btn>
            </div>
            {error ? <div className="mt-2"><Alert tone="error">{error}</Alert></div> : null}
          </form>
        ) : (
          <p className="text-xs text-slate-500">Rabat niestandardowy (dowolny procent lub kwota) może dodać menedżer, właściciel albo kasjer po podniesieniu uprawnień kartą menedżera. Działa tylko na ten paragon.</p>
        )}
      </div>
    </Modal>
  );
}

export { appliedFromDiscount };
