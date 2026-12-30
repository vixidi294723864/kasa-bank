"use client";

// Zakładka „Auto promocje” (właściciel): automatyczne promocje systemowe – ustawienia, statystyki, lista.
import { CalendarClock, Flame, Lock, Plus, Power, Search, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Field, Input, Spinner, cx } from "@/components/ui";
import { AUTO_PROMO_TYPES, AUTO_PROMO_TYPE_LABEL, defaultAutoPromoSettings, normalizeAutoPromoSettings } from "@/lib/automation";
import {
  createAutoPromoForOwner,
  deleteAutoPromoForOwner,
  saveAutoPromoSettingsForOwner,
  setAutoPromoActiveForOwner,
} from "@/lib/automation-actions";
import { loadAutoPromoSettings } from "@/lib/automation-run";
import { fmtDate, fmtDateTime, fmtPln, parsePln } from "@/lib/money";
import { OWNER_ONLY_MESSAGE, canManageAutomation, canViewAutomation } from "@/lib/permissions";
import { promoStatus } from "@/lib/promotions";
import type { AutoPromoType, AutoPromoSettings, Promotion } from "@/lib/types";
import type { PosCtx } from "../ctx";

export function AutoPromocjePanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, promotions, setPromotions, products, categories, toast } = pos;
  const canEdit = canManageAutomation(staff);
  const canView = canViewAutomation(staff);
  const [settings, setSettings] = useState<AutoPromoSettings>(() => defaultAutoPromoSettings());
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [maxAmountText, setMaxAmountText] = useState("");
  const [productQuery, setProductQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await loadAutoPromoSettings(backend, store.id);
        if (cancelled) return;
        setSettings(s);
        setMaxAmountText(s.maxAmount > 0 ? fmtPln(s.maxAmount).replace(" zł", "") : "");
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

  const autoPromos = useMemo(
    () =>
      promotions
        .filter((p) => p.source === "auto")
        .sort((a, b) => (b.autoDay ?? "").localeCompare(a.autoDay ?? "") || b.id.localeCompare(a.id)),
    [promotions],
  );
  const totalUses = autoPromos.reduce((s, p) => s + Math.max(0, p.usageCount ?? 0), 0);
  const activeAuto = autoPromos.filter((p) => promoStatus(p) === "active");

  const sortedCats = useMemo(() => [...categories].sort((a, b) => a.order - b.order), [categories]);
  const productResults = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return products.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.includes(q))).slice(0, 12);
  }, [products, productQuery]);

  function patch(next: Partial<AutoPromoSettings>) {
    if (!canEdit) return;
    setSettings((s) => ({ ...s, ...next }));
    setError("");
  }

  function toggleType(t: AutoPromoType) {
    if (!canEdit) return;
    setSettings((s) => {
      const has = s.allowedTypes.includes(t);
      const next = has ? s.allowedTypes.filter((x) => x !== t) : [...s.allowedTypes, t];
      return { ...s, allowedTypes: next.length > 0 ? next : s.allowedTypes };
    });
  }

  async function save(runNow: boolean) {
    setError("");
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    const maxAmount = maxAmountText.trim() === "" ? 0 : parsePln(maxAmountText);
    if (maxAmount === null || maxAmount < 0) {
      setError("Podaj poprawną maksymalną kwotę rabatu w zł, np. 5,00 (albo zostaw puste = bez limitu kwoty).");
      return;
    }
    const clean = normalizeAutoPromoSettings({ ...settings, maxAmount });
    setSaving(true);
    try {
      // Zapis ustawień + od razu uzupełnienie dzisiejszego dnia (właściciel; pilnowane w warstwie danych).
      const out = await saveAutoPromoSettingsForOwner(staff, backend, {
        storeId: store.id,
        settings: clean,
        products,
        categories,
        promotions,
      });
      setSettings(out.settings);
      if (out.created.length > 0) setPromotions((l) => [...l, ...out.created]);
      toast(
        out.created.length > 0
          ? `Zapisano ustawienia i utworzono od razu ${out.created.length} promocji systemowych.`
          : runNow || clean.enabled
            ? "Zapisano ustawienia automatu. Brak nowych promocji na dziś (już wygenerowane)."
            : "Zapisano ustawienia automatu (wyłączony).",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać ustawień.");
    } finally {
      setSaving(false);
    }
  }

  async function addOne() {
    setError("");
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    const p = normalizeAutoPromoSettings({
      ...settings,
      maxAmount: maxAmountText.trim() === "" ? 0 : parsePln(maxAmountText) ?? settings.maxAmount,
    });
    try {
      const created = await createAutoPromoForOwner(staff, backend, {
        storeId: store.id,
        settings: p,
        products,
        categories,
        promotions,
      });
      if (!created) {
        toast("Nie udało się utworzyć promocji – zaznacz więcej rodzajów promocji albo usuń wykluczenia.");
        return;
      }
      setPromotions((l) => [...l, created]);
      toast(`Dodano promocję systemową: ${created.name.replace(/^Auto:\s*/, "")}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać promocji.");
    }
  }

  async function togglePromo(p: Promotion) {
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    try {
      const next = await setAutoPromoActiveForOwner(staff, backend, p, !p.active);
      setPromotions((l) => l.map((x) => (x.id === next.id ? next : x)));
      toast(next.active ? `Promocja „${p.name}” włączona.` : `Promocja „${p.name}” wyłączona.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Nie udało się zmienić promocji.");
    }
  }

  async function removePromo(p: Promotion) {
    if (!canEdit) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    if (!confirm(`Usunąć systemową promocję „${p.name}”?`)) return;
    try {
      await deleteAutoPromoForOwner(staff, backend, p);
      setPromotions((l) => l.filter((x) => x.id !== p.id));
      toast("Promocja systemowa usunięta.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Nie udało się usunąć promocji.");
    }
  }

  if (!canView) {
    return (
      <Card>
        <EmptyState
          icon={<Lock className="h-10 w-10" />}
          title="Brak dostępu"
          text="Auto promocje widzi tylko właściciel i menedżer (menedżer tylko do podglądu)."
        />
      </Card>
    );
  }

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Spinner /> Wczytywanie automatu…
      </div>
    );
  }

  const num = (v: string) => v.replace(/\D/g, "");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <Sparkles className="h-6 w-6 text-sky-500" /> Auto promocje
          </h1>
          <p className="text-sm text-slate-500">
            Automat codziennie losuje produkty z bazy i tworzy promocje systemowe z Twoich ustawień. Działają w kasie tak samo jak ręczne
            (te same zasady łączenia, kafelki i „Przeceny”).
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" onClick={() => void addOne()} disabled={saving}>
              <Plus className="h-4 w-4" /> Dodaj promocję systemową
            </Btn>
            <Btn onClick={() => void save(true)} disabled={saving}>
              {saving ? <Spinner /> : <Power className="h-4 w-4" />} Zapisz ustawienia
            </Btn>
          </div>
        ) : null}
      </div>

      {!canEdit ? (
        <div className="flex items-start gap-3 rounded-2xl bg-violet-50 px-4 py-3 text-sm text-violet-900 ring-1 ring-violet-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b>Podgląd – tylko odczyt.</b> {OWNER_ONLY_MESSAGE} Widzisz ustawienia, statystyki, promocje systemowe, licznik użyć i terminy.
          </div>
        </div>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Przełącznik */}
      <Card className={cx("flex flex-wrap items-center justify-between gap-4 p-5", settings.enabled ? "border-sky-200 bg-sky-50/60" : "")}>
        <div className="flex items-start gap-3">
          <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", settings.enabled ? "bg-sky-500 text-white" : "bg-slate-100 text-slate-500")}>
            <Sparkles className="h-6 w-6" />
          </span>
          <div>
            <div className="text-lg font-extrabold text-slate-900">Automatyczne promocje {settings.enabled ? "włączone" : "wyłączone"}</div>
            <div className="text-sm text-slate-500">
              Gdy włączone, system dopisuje nowe promocje codziennie i sam uzupełnia zaległe dni (przy otwarciu kasy oraz z harmonogramu o 4:00).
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
            settings.enabled ? "bg-sky-500" : "bg-slate-300",
          )}
          title={canEdit ? (settings.enabled ? "Wyłącz automat" : "Włącz automat") : OWNER_ONLY_MESSAGE}
          aria-pressed={settings.enabled}
        >
          <span className={cx("absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all", settings.enabled ? "left-8" : "left-1")} />
        </button>
      </Card>

      {!settings.enabled ? (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200/70">
          Automat jest wyłączony – nie tworzy promocji.{" "}
          {canEdit ? (
            <>
              Włącz przełącznik, ustaw szczegóły i kliknij <b>Zapisz ustawienia</b>.
            </>
          ) : (
            "Włączyć i zmienić ustawienia może tylko właściciel."
          )}
        </div>
      ) : null}

      {/* Statystyki */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-100 text-sky-700">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <div className="text-2xl font-extrabold tabular-nums text-slate-900">{autoPromos.length}</div>
            <div className="text-xs font-semibold text-slate-500">promocji systemowych łącznie</div>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
            <Flame className="h-5 w-5" />
          </span>
          <div>
            <div className="text-2xl font-extrabold tabular-nums text-slate-900">{totalUses}</div>
            <div className="text-xs font-semibold text-slate-500">użyć na zapłaconych paragonach</div>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-700">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <div className="text-2xl font-extrabold tabular-nums text-slate-900">{activeAuto.length}</div>
            <div className="text-xs font-semibold text-slate-500">działających teraz promocji systemowych</div>
          </div>
        </Card>
      </div>

      {/* Ustawienia */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Ile i jakie promocje tworzy system</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nowych promocji dziennie" hint="Liczba od 0 do 20.">
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.dailyCount)} onChange={(e) => patch({ dailyCount: Number(num(e.target.value).slice(0, 2) || 0) })} className="max-w-[140px] text-center text-lg font-bold" />
            </Field>
            <Field label="Czas trwania (dni)" hint="0 = bez terminu. Po tym czasie promocja sama wygasa.">
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.durationDays)} onChange={(e) => patch({ durationDays: Number(num(e.target.value).slice(0, 3) || 0) })} className="max-w-[140px] text-center text-lg font-bold" />
            </Field>
            <Field label="Maksymalny rabat (%)" hint="System nie da większego procentu.">
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.maxPercent)} onChange={(e) => patch({ maxPercent: Number(num(e.target.value).slice(0, 3) || 0) })} className="max-w-[140px] text-center text-lg font-bold" />
            </Field>
            <Field label="Maksymalny rabat (zł)" hint="Puste = bez limitu kwoty. Rabat nigdy nie przekroczy tej kwoty.">
              <Input disabled={!canEdit} inputMode="decimal" value={maxAmountText} onChange={(e) => setMaxAmountText(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="bez limitu" className="max-w-[160px] text-center text-lg font-bold" />
            </Field>
            <Field label="Maksymalnie skorzystań" hint="Puste / 0 = bez limitu. Po tylu użyciach promocja sama się wyłącza.">
              <Input disabled={!canEdit} inputMode="numeric" value={settings.maxUses > 0 ? String(settings.maxUses) : ""} onChange={(e) => patch({ maxUses: Number(num(e.target.value).slice(0, 6) || 0) })} placeholder="bez limitu" className="max-w-[160px] text-center text-lg font-bold" />
            </Field>
          </div>

          <Field label="Rodzaje promocji, które może losować system" hint="Kliknij, aby włączyć lub wyłączyć rodzaj promocji.">
            <div className="flex flex-wrap gap-1.5">
              {AUTO_PROMO_TYPES.map((t) => {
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
                      on ? "border-sky-500 bg-sky-50 text-sky-800" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                    )}
                  >
                    {AUTO_PROMO_TYPE_LABEL[t]}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Zakres N i M w „kup N + M”" hint="System losuje N (sztuki w pełnej cenie) oraz M (dodatkowe sztuki) z tych zakresów. N jest też progiem ilościowym dla pozostałych promocji.">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-600">
              <span>N od</span>
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.minQtyMin)} onChange={(e) => patch({ minQtyMin: Number(num(e.target.value).slice(0, 2) || 1) })} className="h-10 w-16 text-center font-bold" />
              <span>do</span>
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.minQtyMax)} onChange={(e) => patch({ minQtyMax: Number(num(e.target.value).slice(0, 2) || 1) })} className="h-10 w-16 text-center font-bold" />
              <span className="ml-2">M od</span>
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.extraQtyMin)} onChange={(e) => patch({ extraQtyMin: Number(num(e.target.value).slice(0, 2) || 1) })} className="h-10 w-16 text-center font-bold" />
              <span>do</span>
              <Input disabled={!canEdit} inputMode="numeric" value={String(settings.extraQtyMax)} onChange={(e) => patch({ extraQtyMax: Number(num(e.target.value).slice(0, 2) || 1) })} className="h-10 w-16 text-center font-bold" />
            </div>
          </Field>
        </Card>

        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Wykluczenia (opcjonalnie)</h2>
          <div>
            <div className="mb-1.5 text-sm font-semibold text-slate-700">Kategorie wykluczone</div>
            <div className="flex flex-wrap gap-1.5">
              {sortedCats.map((c) => {
                const on = settings.excludedCategoryIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() =>
                      patch({
                        excludedCategoryIds: on ? settings.excludedCategoryIds.filter((x) => x !== c.id) : [...settings.excludedCategoryIds, c.id],
                      })
                    }
                    className={cx(
                      "h-9 rounded-xl border-2 px-3 text-xs font-bold transition",
                      canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                      on ? "border-rose-400 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    {c.emoji} {c.name}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">Zaznaczone kategorie (na czerwono) są pomijane przez automat.</p>
          </div>

          <div>
            <div className="mb-1.5 text-sm font-semibold text-slate-700">Produkty wykluczone</div>
            {settings.excludedProductIds.length > 0 ? (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {settings.excludedProductIds.map((id) => {
                  const p = products.find((x) => x.id === id);
                  return (
                    <span key={id} className="inline-flex items-center gap-1 rounded-full bg-rose-50 py-1 pl-2.5 pr-1 text-xs font-bold text-rose-800 ring-1 ring-rose-200">
                      {p?.name ?? id}
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => patch({ excludedProductIds: settings.excludedProductIds.filter((x) => x !== id) })}
                          className="grid h-5 w-5 cursor-pointer place-items-center rounded-full hover:bg-rose-100"
                          aria-label="Usuń wykluczenie"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      ) : null}
                    </span>
                  );
                })}
              </div>
            ) : null}
            {canEdit ? (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input value={productQuery} onChange={(e) => setProductQuery(e.target.value)} placeholder="Szukaj produktu do wykluczenia…" className="pl-10" />
                </div>
              </>
            ) : null}
            {canEdit && productResults.length > 0 ? (
              <div className="mt-2 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
                {productResults.map((p) => {
                  const already = settings.excludedProductIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={already}
                      onClick={() => {
                        patch({ excludedProductIds: [...settings.excludedProductIds, p.id] });
                        setProductQuery("");
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-rose-50 disabled:cursor-default disabled:opacity-40"
                    >
                      <span className="min-w-0 truncate font-semibold text-slate-800">{p.name}</span>
                      <span className="shrink-0 text-xs text-slate-500">{already ? "wykluczony" : fmtPln(p.price)}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      {/* Lista promocji systemowych */}
      <div>
        <h2 className="mb-2 text-lg font-extrabold text-slate-900">Promocje systemowe ({autoPromos.length})</h2>
        {autoPromos.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Sparkles className="h-10 w-10" />}
              title="Automat nie utworzył jeszcze promocji"
              text="Włącz automat i kliknij „Zapisz ustawienia” albo dodaj promocję systemową ręcznie. Promocje systemowe zobaczysz też w zakładce Promocje."
            />
          </Card>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {autoPromos.map((p) => {
              const st = promoStatus(p);
              return (
                <Card key={p.id} className={cx("flex items-start gap-3 p-4", st !== "active" && "opacity-60")}>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-100 text-sky-700">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="truncate text-sm font-bold text-slate-900">{p.name.replace(/^Auto:\s*/, "")}</div>
                      {st === "active" ? <Badge color="emerald">Działa</Badge> : null}
                      {st === "off" ? <Badge color="slate">Wyłączona</Badge> : null}
                      {st === "expired" ? <Badge color="rose">Wygasła</Badge> : null}
                      {st === "exhausted" ? <Badge color="amber">Limit użyć</Badge> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">użyto {p.usageCount ?? 0} razy{p.usageLimit ? ` / limit ${p.usageLimit}` : ""}</span>
                      <span>{p.expiresAt ? `wygasa ${fmtDateTime(p.expiresAt)}` : "bez terminu"}</span>
                      {p.autoDay ? <span>automat: {fmtDate(`${p.autoDay}T12:00:00`)}</span> : null}
                    </div>
                  </div>
                  {canEdit ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => void togglePromo(p)}
                        className={cx("relative h-7 w-12 cursor-pointer rounded-full transition", p.active ? "bg-sky-500" : "bg-slate-300")}
                        title={p.active ? "Wyłącz promocję" : "Włącz promocję"}
                        aria-pressed={p.active}
                      >
                        <span className={cx("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", p.active ? "left-[22px]" : "left-0.5")} />
                      </button>
                      <button onClick={() => void removePromo(p)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Usuń">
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
    </div>
  );
}
