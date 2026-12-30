"use client";

// Zakładka „Kupony” (właściciel): automatyczny przydział kuponów klientom, ustawienia, lista i ręczne dodawanie.
import { Ban, CalendarClock, Lock, Plus, Power, Search, Ticket, Trash2, UserRound, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Field, Input, Modal, Spinner, cx } from "@/components/ui";
import {
  COUPON_TYPES,
  COUPON_TYPE_LABEL,
  couponDescription,
  couponEffectiveStatus,
  couponName,
  couponNeedsProduct,
} from "@/lib/coupons";
import { defaultCouponSettings } from "@/lib/automation";
import { deleteCouponForOwner, saveCouponForOwner, saveCouponSettingsForOwner } from "@/lib/automation-actions";
import { loadCouponSettings } from "@/lib/automation-run";
import { newId } from "@/lib/ids";
import { fmtDateTime, fmtPln, parsePln } from "@/lib/money";
import { OWNER_ONLY_MESSAGE, canManageAutomation, canViewAutomation } from "@/lib/permissions";
import type { Coupon, CouponEffectiveStatus, CouponSettings, CouponType, Customer, Product } from "@/lib/types";
import type { PosCtx } from "../ctx";

type StatusFilter = "all" | CouponEffectiveStatus;

const STATUS_LABEL: Record<CouponEffectiveStatus, string> = {
  active: "Aktywny",
  used: "Użyty",
  expired: "Wygasły",
  cancelled: "Anulowany",
};

const STATUS_COLOR: Record<CouponEffectiveStatus, "emerald" | "slate" | "rose" | "amber"> = {
  active: "emerald",
  used: "slate",
  expired: "rose",
  cancelled: "amber",
};

interface ManualForm {
  customerId: string;
  type: CouponType;
  value: string;
  productId: string;
  minQty: string;
  extraQty: string;
  validity: string;
}

function emptyManual(validityDays: number | null): ManualForm {
  return { customerId: "", type: "percent", value: "10", productId: "", minQty: "2", extraQty: "1", validity: validityDays == null ? "" : String(validityDays) };
}

export function KuponyPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, customers, products, coupons, setCoupons, toast } = pos;
  const canEdit = canManageAutomation(staff);
  const canView = canViewAutomation(staff);
  const [settings, setSettings] = useState<CouponSettings>(() => defaultCouponSettings());
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [maxAmountText, setMaxAmountText] = useState("");
  const [validityText, setValidityText] = useState("2");
  const [filter, setFilter] = useState<StatusFilter>("all");

  const [manual, setManual] = useState<ManualForm | null>(null);
  const [manualError, setManualError] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [manualSaving, setManualSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await loadCouponSettings(backend, store.id);
        if (cancelled) return;
        setSettings(s);
        setMaxAmountText(s.maxAmount > 0 ? fmtPln(s.maxAmount).replace(" zł", "") : "");
        setValidityText(s.validityDays == null ? "" : String(s.validityDays));
      } catch {
        // zostają ustawienia domyślne
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backend, store.id]);

  const now = Date.now();
  const sorted = useMemo(
    () =>
      [...coupons]
        .map((c) => ({ c, status: couponEffectiveStatus(c, now) }))
        .sort((a, b) => b.c.createdAt.localeCompare(a.c.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coupons, Math.floor(now / 30000)],
  );
  const counts = useMemo(() => {
    const out: Record<CouponEffectiveStatus, number> = { active: 0, used: 0, expired: 0, cancelled: 0 };
    for (const x of sorted) out[x.status]++;
    return out;
  }, [sorted]);
  const visible = useMemo(() => (filter === "all" ? sorted : sorted.filter((x) => x.status === filter)), [sorted, filter]);

  const customerById = (id: string): Customer | undefined => customers.find((c) => c.id === id);
  const productById = (id: string | null): Product | undefined => (id ? products.find((p) => p.id === id) : undefined);

  function patch(next: Partial<CouponSettings>) {
    if (!canEdit) return;
    setSettings((s) => ({ ...s, ...next }));
    setError("");
  }

  function toggleType(t: CouponType) {
    if (!canEdit) return;
    setSettings((s) => {
      const has = s.allowedTypes.includes(t);
      const next = has ? s.allowedTypes.filter((x) => x !== t) : [...s.allowedTypes, t];
      return { ...s, allowedTypes: next.length > 0 ? next : s.allowedTypes };
    });
  }

  async function save() {
    setError("");
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    const maxAmount = maxAmountText.trim() === "" ? 0 : parsePln(maxAmountText);
    if (maxAmount === null || maxAmount < 0) {
      setError("Podaj poprawną maksymalną kwotę rabatu w zł, np. 10,00 (albo zostaw puste = bez limitu kwoty).");
      return;
    }
    let validityDays: number | null = null;
    if (validityText.trim() !== "") {
      const d = Math.floor(Number(validityText.replace(",", ".")));
      if (!Number.isFinite(d) || d < 1 || d > 365) {
        setError("Ważność kuponu to liczba dni od 1 do 365 (albo puste pole = bez terminu).");
        return;
      }
      validityDays = d;
    }
    setSaving(true);
    try {
      // Zapis ustawień + ewentualny dzisiejszy przydział (właściciel; pilnowane w warstwie danych).
      const out = await saveCouponSettingsForOwner(staff, backend, {
        storeId: store.id,
        settings: { ...settings, maxAmount, validityDays },
        products,
        customers,
        coupons,
      });
      setSettings(out.settings);
      setValidityText(out.settings.validityDays == null ? "" : String(out.settings.validityDays));
      if (out.created.length > 0) setCoupons((l) => [...out.created, ...l]);
      toast(
        out.created.length > 0
          ? `Zapisano ustawienia i przydzielono od razu ${out.created.length} kuponów.`
          : out.settings.enabled
            ? "Zapisano ustawienia kuponów. Na dziś nie ma nowych kuponów (już przydzielone)."
            : "Zapisano ustawienia kuponów (automat wyłączony).",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać ustawień.");
    } finally {
      setSaving(false);
    }
  }

  async function setCouponStatus(c: Coupon, status: Coupon["status"]) {
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    try {
      const next = await saveCouponForOwner(staff, backend, { ...c, status });
      setCoupons((l) => l.map((x) => (x.id === next.id ? next : x)));
      toast(status === "cancelled" ? "Kupon anulowany." : "Kupon przywrócony.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Nie udało się zmienić kuponu.");
    }
  }

  async function removeCoupon(c: Coupon) {
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    if (!confirm(`Usunąć kupon „${c.name}”?`)) return;
    try {
      await deleteCouponForOwner(staff, backend, c.id);
      setCoupons((l) => l.filter((x) => x.id !== c.id));
      toast("Kupon usunięty.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Nie udało się usunąć kuponu.");
    }
  }

  /* ------------------------------ ręczne dodawanie ------------------------------ */

  const customerResults = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    const list = q
      ? customers.filter((c) => `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) || c.number.includes(q))
      : customers;
    return [...list].sort((a, b) => a.lastName.localeCompare(b.lastName, "pl")).slice(0, 12);
  }, [customers, customerQuery]);

  const productResults = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const list = !q || q.length < 2 ? products : products.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.includes(q)));
    return list.slice(0, 12);
  }, [products, productQuery]);

  function openManual() {
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    setManualError("");
    setCustomerQuery("");
    setProductQuery("");
    setManual(emptyManual(settings.validityDays));
  }

  async function addManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manual) return;
    setManualError("");
    if (!canEdit) {
      setManualError(OWNER_ONLY_MESSAGE);
      return;
    }
    if (!manual.customerId) {
      setManualError("Wybierz klienta programu lojalnościowego.");
      return;
    }
    const product = manual.productId ? products.find((p) => p.id === manual.productId) ?? null : null;
    const needsProduct = couponNeedsProduct(manual.type);
    if (needsProduct && !product) {
      setManualError("Wybierz produkt objęty kuponem.");
      return;
    }
    if (needsProduct && product?.byWeight) {
      setManualError("Kupon na produkt nie działa dla produktów na wagę.");
      return;
    }
    let value = 0;
    let minQty: number | undefined;
    let extraQty: number | undefined;
    if (manual.type === "percent") {
      const v = Number(manual.value.replace(",", "."));
      if (!Number.isFinite(v) || v <= 0 || v > 100) {
        setManualError("Procent rabatu musi być liczbą od 1 do 100.");
        return;
      }
      value = v;
    } else if (manual.type === "amount") {
      const gr = parsePln(manual.value);
      if (gr === null || gr <= 0) {
        setManualError("Podaj poprawną kwotę rabatu, np. 5,00.");
        return;
      }
      value = gr;
    } else if (manual.type === "bundle_price") {
      const n = Math.floor(Number(manual.minQty));
      if (!Number.isFinite(n) || n < 2 || n > 99) {
        setManualError("Liczba sztuk w zestawie musi być liczbą całkowitą od 2 do 99.");
        return;
      }
      const gr = parsePln(manual.value);
      if (gr === null || gr <= 0) {
        setManualError("Podaj poprawną cenę zestawu, np. 5,00.");
        return;
      }
      if (product && gr >= n * product.price) {
        setManualError("Cena zestawu musi być niższa niż zwykła cena tych sztuk.");
        return;
      }
      minQty = n;
      value = gr;
    } else if (manual.type === "next_free") {
      const n = Math.floor(Number(manual.minQty));
      const m = Math.floor(Number(manual.extraQty));
      if (!Number.isFinite(n) || n < 1 || n > 99 || !Number.isFinite(m) || m < 1 || m > 99) {
        setManualError("Liczby N i M muszą być liczbami całkowitymi od 1 do 99.");
        return;
      }
      minQty = n;
      extraQty = m;
      value = 0;
    } else {
      value = 0;
    }
    let expiresAt: string | null = null;
    if (manual.validity.trim() !== "") {
      const d = Math.floor(Number(manual.validity));
      if (!Number.isFinite(d) || d < 1 || d > 365) {
        setManualError("Ważność kuponu to liczba dni od 1 do 365 (albo puste pole = bez terminu).");
        return;
      }
      expiresAt = new Date(Date.now() + d * 86_400_000).toISOString();
    }
    const coupon: Coupon = {
      id: newId("kpn"),
      storeId: store.id,
      customerId: manual.customerId,
      name: couponName(manual.type, value, product, minQty, extraQty),
      type: manual.type,
      value,
      productId: needsProduct || (manual.type === "percent" && product) ? product?.id ?? null : null,
      minQty,
      extraQty,
      status: "active",
      createdAt: new Date().toISOString(),
      expiresAt,
      usedAt: null,
      usedReceiptId: null,
      source: "manual",
      autoDay: null,
    };
    setManualSaving(true);
    try {
      const saved = await saveCouponForOwner(staff, backend, coupon);
      setCoupons((l) => [saved, ...l]);
      toast(`Dodano kupon dla klienta: ${saved.name}`);
      setManual(null);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : "Nie udało się zapisać kuponu.");
    } finally {
      setManualSaving(false);
    }
  }

  if (!canView) {
    return (
      <Card>
        <EmptyState
          icon={<Lock className="h-10 w-10" />}
          title="Brak dostępu"
          text="Kupony widzi tylko właściciel i menedżer (menedżer tylko do podglądu)."
        />
      </Card>
    );
  }

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Spinner /> Wczytywanie kuponów…
      </div>
    );
  }

  const manualCustomer = manual ? customerById(manual.customerId) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <Ticket className="h-6 w-6 text-amber-500" /> Kupony
          </h1>
          <p className="text-sm text-slate-500">
            Kupon to karta dla konkretnego klienta programu lojalnościowego. Przy kasie, po zeskanowaniu karty klienta z aktywnymi kuponami,
            kasjer widzi okno z kuponami. Kupon działa tylko na jeden paragon i tylko raz – po zapłacie oznacza się jako użyty.
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" onClick={openManual} disabled={saving}>
              <Plus className="h-4 w-4" /> Dodaj kupon ręcznie
            </Btn>
            <Btn onClick={() => void save()} disabled={saving}>
              {saving ? <Spinner /> : <Power className="h-4 w-4" />} Zapisz ustawienia
            </Btn>
          </div>
        ) : null}
      </div>

      {!canEdit ? (
        <div className="flex items-start gap-3 rounded-2xl bg-violet-50 px-4 py-3 text-sm text-violet-900 ring-1 ring-violet-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b>Podgląd – tylko odczyt.</b> {OWNER_ONLY_MESSAGE} Widzisz ustawienia, statystyki, listę kuponów, terminy i statusy.
          </div>
        </div>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Przełącznik */}
      <Card className={cx("flex flex-wrap items-center justify-between gap-4 p-5", settings.enabled ? "border-amber-200 bg-amber-50/60" : "")}>
        <div className="flex items-start gap-3">
          <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", settings.enabled ? "bg-amber-400 text-slate-900" : "bg-slate-100 text-slate-500")}>
            <Ticket className="h-6 w-6" />
          </span>
          <div>
            <div className="text-lg font-extrabold text-slate-900">Automatyczne przydzielanie kuponów {settings.enabled ? "włączone" : "wyłączone"}</div>
            <div className="text-sm text-slate-500">
              Codziennie system losuje klientów z kartą i przydziela im kupony z poniższych ustawień. Zaległe dni uzupełnia przy otwarciu kasy oraz z harmonogramu o 4:00.
              {settings.lastRunDay ? ` Ostatni przebieg: ${settings.lastRunDay}.` : " Automat jeszcze nie był uruchomiony."}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => (canEdit ? patch({ enabled: !settings.enabled }) : toast(OWNER_ONLY_MESSAGE))}
          className={cx(
            "relative h-9 w-16 shrink-0 rounded-full transition",
            canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-60",
            settings.enabled ? "bg-amber-400" : "bg-slate-300",
          )}
          title={canEdit ? (settings.enabled ? "Wyłącz automat" : "Włącz automat") : OWNER_ONLY_MESSAGE}
          aria-pressed={settings.enabled}
        >
          <span className={cx("absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all", settings.enabled ? "left-8" : "left-1")} />
        </button>
      </Card>

      {/* Statystyki */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            { key: "active", label: "Aktywne", color: "bg-emerald-50 text-emerald-700" },
            { key: "used", label: "Użyte", color: "bg-slate-100 text-slate-700" },
            { key: "expired", label: "Wygasłe", color: "bg-rose-50 text-rose-700" },
            { key: "cancelled", label: "Anulowane", color: "bg-amber-50 text-amber-800" },
          ] as const
        ).map((x) => (
          <button
            key={x.key}
            type="button"
            onClick={() => setFilter(filter === x.key ? "all" : x.key)}
            className={cx(
              "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border-2 bg-white p-4 text-left transition",
              filter === x.key ? "border-emerald-400 shadow-sm" : "border-slate-200 hover:border-slate-300",
            )}
          >
            <span className="text-xs font-bold text-slate-500">{x.label}</span>
            <span className={cx("rounded-xl px-2.5 py-1 text-lg font-extrabold tabular-nums", x.color)}>{counts[x.key]}</span>
          </button>
        ))}
        <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <span className="text-xs font-bold text-slate-500">Wszystkie</span>
          <span className="rounded-xl bg-sky-50 px-2.5 py-1 text-lg font-extrabold tabular-nums text-sky-700">{sorted.length}</span>
        </div>
      </div>

      {/* Ustawienia */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Kto i ile kuponów dostaje</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kuponów dziennie" hint="Losowo wybranym klientom z kartą (0-50).">
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.dailyCount)} onChange={(e) => patch({ dailyCount: Number(e.target.value.replace(/\D/g, "").slice(0, 2) || 0) })} className="max-w-[140px] text-center text-lg font-bold" />
            </Field>
            <Field label="Maksymalny rabat (%)" hint="Dotyczy kuponów procentowych.">
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.maxPercent)} onChange={(e) => patch({ maxPercent: Number(e.target.value.replace(/\D/g, "").slice(0, 3) || 0) })} className="max-w-[140px] text-center text-lg font-bold" />
            </Field>
            <Field label="Maksymalny rabat (zł)" hint="Puste = bez limitu kwoty.">
              <Input disabled={!canEdit} inputMode="decimal" value={maxAmountText} onChange={(e) => setMaxAmountText(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="bez limitu" className="max-w-[160px] text-center text-lg font-bold" />
            </Field>
            <Field label="Ważność kuponu (dni)" hint="Puste = bez terminu. Np. 1 = dzień, 2 = dwa dni.">
              <div className="flex flex-wrap items-center gap-1.5">
                <Input disabled={!canEdit} inputMode="numeric" value={validityText} onChange={(e) => setValidityText(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="bez terminu" className="h-11 w-28 text-center font-bold" />
                {([1, 2, 7, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setValidityText(String(d))}
                    className={cx(
                      "h-9 rounded-lg border-2 px-2.5 text-xs font-bold transition",
                      canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                      validityText === String(d) ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    {d} {d === 1 ? "dzień" : "dni"}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setValidityText("")}
                  className={cx(
                    "h-9 rounded-lg border-2 px-2.5 text-xs font-bold transition",
                    canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                    validityText === "" ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  bez terminu
                </button>
              </div>
            </Field>
          </div>
          <Field label="Rodzaje kuponów, które może losować system" hint="Kliknij, aby włączyć lub wyłączyć rodzaj kuponu.">
            <div className="flex flex-wrap gap-1.5">
              {COUPON_TYPES.map((t) => {
                const on = settings.allowedTypes.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => toggleType(t)}
                    className={cx(
                      "h-9 rounded-xl border-2 px-3 text-xs font-bold transition",
                      canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                      on ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                    )}
                  >
                    {COUPON_TYPE_LABEL[t]}
                  </button>
                );
              })}
            </div>
          </Field>
          <p className="rounded-2xl bg-slate-50 p-3 text-xs leading-snug text-slate-500">
            Kupony dostają wszyscy klienci programu lojalnościowego z kartą (numerem). Kupon „na losowy produkt” – system losuje konkretny produkt
            przy przydziale kuponu i pokazuje go na kuponie. Kupony po wykorzystaniu lub po terminie same przestają być aktywne.
          </p>
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Jak działa kupon przy kasie</h2>
          <ul className="flex flex-col gap-2 text-sm text-slate-600">
            <li className="flex gap-2"><span className="text-amber-500">●</span> Po zeskanowaniu karty klienta (albo wybraniu go z listy) z aktywnymi kuponami kasjer widzi okno z kuponami tego klienta.</li>
            <li className="flex gap-2"><span className="text-amber-500">●</span> Kasjer wybiera kupon – produkt objęty kuponem (jeśli trzeba) dodaje się do paragonu, a kupon działa jak promocja/rabat.</li>
            <li className="flex gap-2"><span className="text-amber-500">●</span> Rabaty z kuponów łączą się z promocjami i rabatami (te same zasady, rabat nigdy nie przekracza wartości pozycji).</li>
            <li className="flex gap-2"><span className="text-amber-500">●</span> W paragonie jest przycisk „Kupony” z liczbą dostępnych kuponów klienta. Można okno zamknąć bez użycia.</li>
            <li className="flex gap-2"><span className="text-amber-500">●</span> Po zapłacie kupon jest oznaczany jako użyty. Zwroty z rabatami działają tak jak dotąd.</li>
          </ul>
        </Card>
      </div>

      {/* Lista kuponów */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-slate-900">Kupony ({filter === "all" ? sorted.length : `${visible.length} z ${sorted.length}`})</h2>
          <div className="flex flex-wrap gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
            {(
              [
                { id: "all", label: "Wszystkie" },
                { id: "active", label: "Aktywne" },
                { id: "used", label: "Użyte" },
                { id: "expired", label: "Wygasłe" },
                { id: "cancelled", label: "Anulowane" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setFilter(t.id)}
                className={cx(
                  "h-8 cursor-pointer rounded-xl px-3 text-xs font-bold transition",
                  filter === t.id ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {visible.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Ticket className="h-10 w-10" />}
              title={coupons.length === 0 ? "Brak kuponów" : "Brak kuponów w tym filtrze"}
              text="Włącz automatyczne przydzielanie (i kliknij „Zapisz ustawienia”) albo dodaj kupon ręcznie wybranemu klientowi."
            />
          </Card>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {visible.map(({ c, status }) => {
              const cust = customerById(c.customerId);
              const prod = productById(c.productId);
              return (
                <Card key={c.id} className={cx("flex items-start gap-3 p-4", status !== "active" && "opacity-70")}>
                  <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", status === "active" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500")}>
                    <Ticket className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="truncate text-sm font-bold text-slate-900">{c.name}</div>
                      <Badge color={STATUS_COLOR[status]}>{STATUS_LABEL[status]}</Badge>
                      <Badge color={c.source === "auto" ? "blue" : "violet"}>{c.source === "auto" ? "automat" : "ręczny"}</Badge>
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-700">
                      {cust ? `${cust.firstName} ${cust.lastName}` : "klient usunięty"} <span className="font-mono font-normal text-slate-500">#{cust?.number ?? "—"}</span>
                    </div>
                    <div className="mt-0.5 text-sm text-slate-600">{couponDescription(c, prod ? [prod] : [])}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      <span>wydano {fmtDateTime(c.createdAt)}</span>
                      <span>{c.expiresAt ? `ważny do ${fmtDateTime(c.expiresAt)}` : "bez terminu"}</span>
                      {c.usedAt ? <span>użyto {fmtDateTime(c.usedAt)}</span> : null}
                    </div>
                  </div>
                  {canEdit ? (
                    <div className="flex shrink-0 items-center gap-1">
                      {c.status === "active" ? (
                        <button
                          onClick={() => void setCouponStatus(c, "cancelled")}
                          className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          title="Anuluj kupon"
                          aria-label="Anuluj kupon"
                        >
                          <Ban className="h-4 w-4" />
                        </button>
                      ) : null}
                      {c.status === "cancelled" ? (
                        <button
                          onClick={() => void setCouponStatus(c, "active")}
                          className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                          title="Przywróć kupon"
                          aria-label="Przywróć kupon"
                        >
                          <CalendarClock className="h-4 w-4" />
                        </button>
                      ) : null}
                      <button
                        onClick={() => void removeCoupon(c)}
                        className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Usuń kupon"
                        aria-label="Usuń kupon"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <Badge color="slate" className="shrink-0">
                      <Lock className="h-3 w-3" /> Podgląd
                    </Badge>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Ręczne dodawanie kuponu */}
      <Modal open={manual !== null} onClose={() => setManual(null)} title="Nowy kupon dla klienta" subtitle="Kupon ręczny działa od razu przy kasie." size="lg">
        {manual ? (
          <form onSubmit={addManual} className="flex flex-col gap-4">
            <div>
              <div className="mb-1.5 text-sm font-semibold text-slate-700">Klient programu lojalnościowego</div>
              {manualCustomer ? (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 p-3">
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <UserRound className="h-4 w-4 text-emerald-700" /> {manualCustomer.firstName} {manualCustomer.lastName}
                    <span className="font-mono text-xs font-medium text-slate-500">#{manualCustomer.number}</span>
                  </span>
                  <button type="button" onClick={() => setManual({ ...manual, customerId: "" })} className="text-xs font-bold text-emerald-700 hover:underline">
                    zmień
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} placeholder="Szukaj klienta po nazwisku lub numerze karty…" className="pl-10" />
                  </div>
                  <div className="mt-2 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
                    {customerResults.length === 0 ? <div className="p-4 text-center text-sm text-slate-500">Brak klientów.</div> : null}
                    {customerResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setManual({ ...manual, customerId: c.id })}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-emerald-50"
                      >
                        <span className="font-semibold text-slate-800">{c.firstName} {c.lastName}</span>
                        <span className="font-mono text-xs text-slate-500">{c.number}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <Field label="Rodzaj kuponu">
              <div className="flex flex-wrap gap-1.5">
                {COUPON_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setManual({
                        ...manual,
                        type: t,
                        value: t === "percent" ? "10" : t === "amount" || t === "bundle_price" ? "5,00" : "",
                      })
                    }
                    className={cx(
                      "h-9 cursor-pointer rounded-xl border-2 px-3 text-xs font-bold transition",
                      manual.type === t ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    {COUPON_TYPE_LABEL[t]}
                  </button>
                ))}
              </div>
            </Field>

            {couponNeedsProduct(manual.type) || manual.type === "percent" ? (
              <div>
                <div className="mb-1.5 text-sm font-semibold text-slate-700">
                  Produkt {manual.type === "percent" ? "(opcjonalny – bez produktu kupon działa na cały koszyk)" : ""}
                </div>
                {manual.productId ? (
                  (() => {
                    const p = productById(manual.productId);
                    return (
                      <div className="mb-2 flex items-center gap-3 rounded-2xl bg-emerald-50 p-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-slate-900">{p?.name ?? "produkt"}</div>
                          <div className="text-xs text-slate-500">{p ? fmtPln(p.price) : ""}</div>
                        </div>
                        <button type="button" onClick={() => setManual({ ...manual, productId: "" })} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-white" aria-label="Wyczyść produkt">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })()
                ) : null}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input value={productQuery} onChange={(e) => setProductQuery(e.target.value)} placeholder="Szukaj produktu po nazwie lub kodzie…" className="pl-10" />
                </div>
                <div className="mt-2 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
                  {productResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={p.byWeight}
                      onClick={() => {
                        setManual({ ...manual, productId: p.id });
                        setProductQuery("");
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="min-w-0 truncate font-semibold text-slate-800">{p.name}</span>
                      <span className="shrink-0 text-xs text-slate-500">{p.byWeight ? "na wagę" : fmtPln(p.price)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              {manual.type === "percent" ? (
                <Field label="Rabat (%)">
                  <Input inputMode="decimal" value={manual.value} onChange={(e) => setManual({ ...manual, value: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="np. 15" className="text-center text-lg font-bold" />
                </Field>
              ) : manual.type === "amount" ? (
                <Field label="Kwota rabatu (zł)">
                  <Input inputMode="decimal" value={manual.value} onChange={(e) => setManual({ ...manual, value: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="np. 5,00" className="text-center text-lg font-bold" />
                </Field>
              ) : manual.type === "bundle_price" ? (
                <>
                  <Field label="Liczba sztuk (N)">
                    <Input inputMode="numeric" value={manual.minQty} onChange={(e) => setManual({ ...manual, minQty: e.target.value.replace(/\D/g, "").slice(0, 2) })} className="text-center text-lg font-bold" />
                  </Field>
                  <Field label="Cena zestawu (zł)">
                    <Input inputMode="decimal" value={manual.value} onChange={(e) => setManual({ ...manual, value: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="np. 5,00" className="text-center text-lg font-bold" />
                  </Field>
                </>
              ) : manual.type === "next_free" ? (
                <>
                  <Field label="Kup N (szt. w pełnej cenie)">
                    <Input inputMode="numeric" value={manual.minQty} onChange={(e) => setManual({ ...manual, minQty: e.target.value.replace(/\D/g, "").slice(0, 2) })} className="text-center text-lg font-bold" />
                  </Field>
                  <Field label="Dodatkowe M gratis">
                    <Input inputMode="numeric" value={manual.extraQty} onChange={(e) => setManual({ ...manual, extraQty: e.target.value.replace(/\D/g, "").slice(0, 2) })} className="text-center text-lg font-bold" />
                  </Field>
                </>
              ) : null}
              <Field label="Ważność (dni)" hint="Puste = bez terminu.">
                <Input inputMode="numeric" value={manual.validity} onChange={(e) => setManual({ ...manual, validity: e.target.value.replace(/\D/g, "").slice(0, 3) })} placeholder="bez terminu" className="text-center text-lg font-bold" />
              </Field>
            </div>

            {manualError ? <Alert tone="error">{manualError}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Btn type="button" variant="secondary" onClick={() => setManual(null)}>
                Anuluj
              </Btn>
              <Btn type="submit" disabled={manualSaving || !manual.customerId}>
                {manualSaving ? <Spinner /> : <Plus className="h-4 w-4" />} Dodaj kupon
              </Btn>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
