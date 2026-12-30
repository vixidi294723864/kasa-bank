"use client";

// Zakładka „Płace”: rozliczenie za okres (miesiąc), stawki godzinowe, premie i dodatki
// oraz ustawienia pracy (limity przerw, praca w odcinkach). Właściciel edytuje, pozostali tylko podgląd.
import { CalendarDays, ChevronLeft, ChevronRight, Coffee, Gift, Lock, Plus, Save, Trash2, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Input, Spinner, cx } from "@/components/ui";
import { fmtPln, fmtPlnPlain, parsePln } from "@/lib/money";
import {
  canEditPay,
  canOpenPlace,
  canViewPayRow,
} from "@/lib/permissions";
import { bonusesTotalFor, calcPeriodPay, fmtHours, MONTH_NAMES, normalizeWorkSettings, periodBounds, roleLabel } from "@/lib/work";
import {
  addPayBonusForOwner,
  assertPayRowVisible,
  deletePayBonusForOwner,
  loadWorkSettings,
  saveWorkSettingsForOwner,
  setPayRateForOwner,
} from "@/lib/work-actions";
import type { PayBonus, PayRate, Shift, Staff, WorkSettings } from "@/lib/types";
import type { PosCtx } from "../ctx";

type BonusKind = "bonus" | "allowance";

interface BonusDraft {
  name: string;
  amount: string;
  kind: BonusKind;
}

const EMPTY_BONUS: BonusDraft = { name: "", amount: "", kind: "bonus" };

function rateToText(rate: number): string {
  return fmtPlnPlain(rate);
}

export function PlacePanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, staffList, toast } = pos;
  const isOwner = canEditPay(staff);
  const allowed = canOpenPlace(staff);

  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const [shifts, setShifts] = useState<Shift[]>([]);
  const [payRates, setPayRates] = useState<PayRate[]>([]);
  const [payBonuses, setPayBonuses] = useState<PayBonus[]>([]);
  const [workSettings, setWorkSettings] = useState<WorkSettings>(() => normalizeWorkSettings(null));
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Formularze (tylko właściciel)
  const [rateText, setRateText] = useState<Record<string, string>>({});
  const [bonusDrafts, setBonusDrafts] = useState<Record<string, BonusDraft>>({});
  const [maxBreaksText, setMaxBreaksText] = useState("2");
  const [maxMinutesText, setMaxMinutesText] = useState("30");
  const [splitEnabled, setSplitEnabled] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, rates, bonuses, ws] = await Promise.all([
        backend.listShifts(store.id),
        backend.listPayRates(store.id),
        backend.listPayBonuses(store.id),
        loadWorkSettings(backend, store.id),
      ]);
      setShifts(s);
      setPayRates(rates);
      setPayBonuses(bonuses);
      setWorkSettings(ws);
      const texts: Record<string, string> = {};
      for (const r of rates) texts[r.staffId] = rateToText(r.hourlyRate);
      setRateText(texts);
      setMaxBreaksText(String(ws.maxBreaksPerShift));
      setMaxMinutesText(String(ws.maxBreakMinutes));
      setSplitEnabled(ws.splitWorkEnabled);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Nie udało się wczytać danych płac.");
    } finally {
      setLoaded(true);
    }
  }, [backend, store.id]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const bounds = useMemo(() => periodBounds(year, month), [year, month]);

  const visibleStaff = useMemo(() => {
    if (!allowed) return [];
    return staffList
      .filter((s) => s.role !== "viewer" && canViewPayRow(staff, s))
      .sort((a, b) => {
        const order: Record<Staff["role"], number> = { owner: 0, manager: 1, seller: 2, viewer: 3 };
        return order[a.role] - order[b.role] || a.name.localeCompare(b.name, "pl");
      });
  }, [allowed, staffList, staff]);

  async function run(fn: () => Promise<void>, okMsg: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
      toast(okMsg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wykonać operacji.");
    } finally {
      setBusy(false);
    }
  }

  function moveMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  }

  const saveRates = () =>
    run(async () => {
      const changes: { staffId: string; rate: number }[] = [];
      for (const s of visibleStaff) {
        const text = rateText[s.id] ?? "";
        const gross = parsePln(text);
        if (gross === null) throw new Error(`Podaj poprawną stawkę dla: ${s.name} (np. 28,50).`);
        const current = payRates.find((r) => r.staffId === s.id)?.hourlyRate ?? 0;
        if (gross !== current) changes.push({ staffId: s.id, rate: gross });
      }
      if (changes.length === 0) throw new Error("Stawki się nie zmieniły.");
      for (const c of changes) await setPayRateForOwner(staff, backend, store.id, c.staffId, c.rate);
    }, "Stawki zapisane.");

  const saveWork = () =>
    run(async () => {
      const b = Number(maxBreaksText);
      const m = Number(maxMinutesText);
      if (!Number.isFinite(b) || !Number.isInteger(b) || b < 0 || b > 20) throw new Error("Liczba przerw na zmianę musi być liczbą całkowitą od 0 do 20.");
      if (!Number.isFinite(m) || !Number.isInteger(m) || m < 0 || m > 720) throw new Error("Łączny czas przerw musi być liczbą minut od 0 do 720.");
      await saveWorkSettingsForOwner(staff, backend, store.id, {
        maxBreaksPerShift: b,
        maxBreakMinutes: m,
        splitWorkEnabled: splitEnabled,
      });
    }, "Ustawienia pracy zapisane.");

  function addBonus(targetId: string) {
    const draft = bonusDrafts[targetId] ?? EMPTY_BONUS;
    const amount = parsePln(draft.amount);
    if (amount === null || amount <= 0) {
      setError("Podaj poprawną kwotę premii albo dodatku, np. 50,00.");
      return;
    }
    setError("");
    void run(async () => {
      await addPayBonusForOwner(staff, backend, {
        storeId: store.id,
        staffId: targetId,
        name: draft.name,
        amount,
        kind: draft.kind,
      });
      setBonusDrafts((d) => ({ ...d, [targetId]: EMPTY_BONUS }));
    }, "Premia/dodatek dodany.");
  }

  function removeBonus(bonus: PayBonus) {
    void run(async () => {
      await deletePayBonusForOwner(staff, backend, bonus.id);
    }, "Premia/dodatek usunięty.");
  }

  if (!allowed) {
    return (
      <Card>
        <EmptyState icon={<Lock className="h-10 w-10" />} title="Brak dostępu do płac" text="Płace widzi właściciel, menedżer oraz sprzedawca (tylko swoje wyliczenie)." />
      </Card>
    );
  }

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Spinner /> Wczytuję płace…
      </div>
    );
  }
  if (loadError) return <Alert tone="error">{loadError}</Alert>;

  const periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Płace</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {isOwner
              ? "Stawki godzinowe, premie i dodatki oraz ustawienia pracy (limity przerw, praca w odcinkach)."
              : staff.role === "manager"
                ? "Wgląd w place pracowników i swoje wyliczenie. Stawki i premie zmienia tylko właściciel."
                : "Twoja stawka, premie i wyliczenie wypłaty. Stawki i premie ustala właściciel."}
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          <button
            type="button"
            onClick={() => moveMonth(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100"
            aria-label="Poprzedni miesiąc"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex min-w-[150px] items-center justify-center gap-1.5 px-2 text-sm font-extrabold text-slate-900">
            <CalendarDays className="h-4 w-4 text-slate-400" /> {periodLabel}
          </div>
          <button
            type="button"
            onClick={() => moveMonth(1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100"
            aria-label="Następny miesiąc"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Ustawienia pracy (limity przerw, praca w odcinkach) */}
      {isOwner ? (
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <Coffee className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-extrabold text-slate-900">Ustawienia pracy i przerw</div>
              <div className="text-xs font-medium text-slate-500">
                Dotyczą wszystkich pracowników i menedżerów. Czas przerwy nie liczy się do czasu pracy.
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Liczba przerw na zmianę</span>
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    value={maxBreaksText}
                    onChange={(e) => setMaxBreaksText(e.target.value)}
                    className="h-11 text-sm font-bold"
                  />
                  <span className="mt-1 block text-xs text-slate-500">0 = brak przerw, np. 2 przerwy na zmianę.</span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Łączny czas przerw (minuty)</span>
                  <Input
                    type="number"
                    min={0}
                    max={720}
                    step={1}
                    value={maxMinutesText}
                    onChange={(e) => setMaxMinutesText(e.target.value)}
                    className="h-11 text-sm font-bold"
                  />
                  <span className="mt-1 block text-xs text-slate-500">Np. 30 min łącznie na całą zmianę.</span>
                </label>
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-slate-700">Praca w odcinkach</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={splitEnabled}
                      onClick={() => setSplitEnabled((v) => !v)}
                      className={cx(
                        "relative h-7 w-12 shrink-0 rounded-full transition-colors",
                        splitEnabled ? "bg-emerald-600" : "bg-slate-300",
                      )}
                    >
                      <span
                        className={cx(
                          "absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all",
                          splitEnabled ? "left-6" : "left-1",
                        )}
                      />
                    </button>
                  </label>
                  <span className="mt-1.5 text-xs text-slate-500">
                    {splitEnabled
                      ? "Włączona: praca może być rozbita na kilka odcinków w zmianie; po zamknięciu się sumuje."
                      : "Wyłączona: jeden odcinek od Startu do Końca pracy."}
                  </span>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium text-slate-500">
                  Limity działają od razu: po wykorzystaniu liczby przerw albo minut przycisk „Przerwa” jest zablokowany.
                </div>
                <Btn onClick={saveWork} disabled={busy}>
                  {busy ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Zapisz ustawienia pracy
                </Btn>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
            <Coffee className="h-4 w-4 text-slate-400" /> Ustawienia pracy:
          </span>
          <span>
            Przerwy: <span className="font-bold text-slate-900">{workSettings.maxBreaksPerShift} na zmianę</span>, łącznie{" "}
            <span className="font-bold text-slate-900">{workSettings.maxBreakMinutes} min</span>
          </span>
          <span>
            Praca w odcinkach: <span className="font-bold text-slate-900">{workSettings.splitWorkEnabled ? "włączona" : "wyłączona"}</span>
          </span>
          <span className="text-xs text-slate-500">Ustawia właściciel.</span>
        </Card>
      )}

      {/* Wyliczenie za okres */}
      <div className="flex flex-wrap items-end justify-between gap-2 pt-1">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Rozliczenie za okres: {periodLabel}</h2>
          <p className="text-xs font-medium text-slate-500">
            Godziny z raportów oddanych i zatwierdzonych × stawka godzinowa + premie i dodatki. Okres wg daty zamknięcia zmiany.
          </p>
        </div>
        {isOwner ? (
          <Btn onClick={saveRates} disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Zapisz stawki
          </Btn>
        ) : null}
      </div>

      {visibleStaff.length === 0 ? (
        <Card>
          <EmptyState icon={<Wallet className="h-10 w-10" />} title="Brak pracowników do rozliczenia" />
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleStaff.map((s) => {
            try {
              assertPayRowVisible(staff, s);
            } catch {
              return null;
            }
            const savedRate = payRates.find((r) => r.staffId === s.id)?.hourlyRate ?? 0;
            const parsed = isOwner ? parsePln(rateText[s.id] ?? "") : null;
            const effectiveRate = isOwner && parsed !== null ? parsed : savedRate;
            const bonuses = payBonuses.filter((b) => b.staffId === s.id);
            const bonusesTotal = bonusesTotalFor(payBonuses, s.id);
            const calc = calcPeriodPay({
              staffId: s.id,
              hourlyRate: effectiveRate,
              bonusesTotal,
              shifts,
              fromIso: bounds.fromIso,
              toIso: bounds.toIso,
            });
            const draft = bonusDrafts[s.id] ?? EMPTY_BONUS;
            const isMe = s.id === staff.id;
            const hiddenManagersNote =
              !isOwner && staff.role === "manager" && s.role === "manager" && !isMe;

            if (hiddenManagersNote) return null;

            return (
              <Card key={s.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-base font-extrabold text-slate-900">{s.name}</div>
                    <Badge color={s.role === "seller" ? "blue" : s.role === "manager" ? "violet" : "emerald"}>{roleLabel(s.role)}</Badge>
                    {isMe ? <Badge color="amber">Twoje wyliczenie</Badge> : null}
                  </div>
                  <div className="text-xs font-medium text-slate-500">
                    {calc.shifts === 0 ? "Brak rozliczonych zmian w tym miesiącu" : `${calc.shifts} ${calc.shifts === 1 ? "zmiana" : calc.shifts < 5 ? "zmiany" : "zmian"} · ${fmtHours(calc.hours)}`}
                  </div>
                </div>

                <div className="grid gap-4 p-5 lg:grid-cols-[1fr_1.3fr]">
                  {/* Stawka i wyliczenie */}
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Stawka godzinowa</div>
                        {isOwner ? (
                          <div className="mt-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={rateText[s.id] ?? ""}
                              onChange={(e) => setRateText((t) => ({ ...t, [s.id]: e.target.value }))}
                              placeholder="np. 28,50"
                              aria-label={`Stawka godzinowa: ${s.name}`}
                              className="h-10 w-24 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-sm font-extrabold text-slate-900 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                            />
                            <span className="text-sm font-semibold text-slate-500">zł/h</span>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-lg font-extrabold text-slate-900">
                            {savedRate > 0 ? `${fmtPln(savedRate)}/h` : "nie ustalono"}
                          </div>
                        )}
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Godziny w okresie</div>
                        <div className="mt-0.5 text-lg font-extrabold text-slate-900">{fmtHours(calc.hours)}</div>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-slate-200/80">
                      <div className="grid grid-cols-3 divide-x divide-slate-100 text-center">
                        <div className="px-3 py-3">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Godziny × stawka</div>
                          <div className="mt-0.5 text-base font-extrabold text-slate-900">{fmtPln(calc.base)}</div>
                        </div>
                        <div className="px-3 py-3">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Premie i dodatki</div>
                          <div className="mt-0.5 text-base font-extrabold text-emerald-700">+ {fmtPln(calc.bonuses)}</div>
                        </div>
                        <div className="bg-emerald-50/60 px-3 py-3">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700/80">Razem do wypłaty</div>
                          <div className="mt-0.5 text-base font-extrabold text-emerald-800">{fmtPln(calc.total)}</div>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-medium text-slate-500">
                      {fmtHours(calc.hours)} × {fmtPln(effectiveRate)}/h + {fmtPln(bonusesTotal)} premii = {fmtPln(calc.total)}
                      {!isOwner ? " · stawki i premie ustala właściciel." : ""}
                    </div>
                  </div>

                  {/* Premie i dodatki */}
                  <div className="rounded-2xl border border-slate-200/80">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                      <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                        <Gift className="h-4 w-4 text-slate-400" /> Premie i dodatki
                      </div>
                      <Badge color={bonuses.length ? "emerald" : "slate"}>{fmtPln(bonusesTotal)}</Badge>
                    </div>
                    {bonuses.length === 0 ? (
                      <div className="px-4 py-4 text-sm text-slate-500">Brak premii i dodatków.</div>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {bonuses.map((b) => (
                          <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-slate-900">{b.name}</div>
                              <div className="text-xs font-medium text-slate-500">{b.kind === "allowance" ? "Dodatek" : "Premia"}</div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="text-sm font-extrabold text-slate-900">{fmtPln(b.amount)}</span>
                              {isOwner ? (
                                <button
                                  type="button"
                                  onClick={() => removeBonus(b)}
                                  disabled={busy}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                  aria-label={`Usuń: ${b.name}`}
                                  title="Usuń"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    {isOwner ? (
                      <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 p-3 sm:grid-cols-[1.3fr_0.7fr_auto_auto]">
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) => setBonusDrafts((d) => ({ ...d, [s.id]: { ...draft, name: e.target.value } }))}
                          placeholder="Nazwa, np. premia za sprzedaż"
                          maxLength={80}
                          aria-label={`Nazwa premii: ${s.name}`}
                          className="h-10 min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={draft.amount}
                          onChange={(e) => setBonusDrafts((d) => ({ ...d, [s.id]: { ...draft, amount: e.target.value } }))}
                          placeholder="Kwota zł"
                          aria-label={`Kwota premii: ${s.name}`}
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-right text-sm font-bold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                        />
                        <select
                          value={draft.kind}
                          onChange={(e) => setBonusDrafts((d) => ({ ...d, [s.id]: { ...draft, kind: e.target.value as BonusKind } }))}
                          aria-label={`Rodzaj: ${s.name}`}
                          className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-emerald-500"
                        >
                          <option value="bonus">Premia</option>
                          <option value="allowance">Dodatek</option>
                        </select>
                        <Btn size="sm" className="h-10" onClick={() => addBonus(s.id)} disabled={busy}>
                          <Plus className="h-4 w-4" /> Dodaj
                        </Btn>
                      </div>
                    ) : null}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="px-1 text-xs font-medium text-slate-500">
        {isOwner
          ? "Właściciel widzi i edytuje stawki oraz premie wszystkich: pracowników, menedżerów i swoje."
          : staff.role === "manager"
            ? "Menedżer widzi stawki i wyliczenia pracowników oraz swoje. Stawki i płace innych menedżerów widzi tylko właściciel."
            : "Sprzedawca widzi tylko swoją stawkę, premie i wyliczenie."}
      </div>
    </div>
  );
}
