"use client";

// Zakładka „Płace”: ustawienia pracy (przerwy, praca w odcinkach, dzienny limit, nadgodziny),
// stawki godzinowe ról (kasjer, menedżer) oraz premie, dodatki i kary finansowe osób.
// Edytuje tylko właściciel. Menedżer widzi tylko odczyt: stawki kasjerów i menedżerów oraz ustawienia;
// nie widzi listy osób ani kwot premii i kar (tylko sumę w zakładce „Wypłaty”). Właściciel nie ma płacy.
import { Coffee, Gift, Lock, Plus, Save, Trash2, Timer, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Input, Spinner, cx } from "@/components/ui";
import { fmtPln, fmtPlnPlain, parsePln } from "@/lib/money";
import { canEditPay, canOpenPlace } from "@/lib/permissions";
import { BONUS_KIND_LABEL, bonusesTotalFor, normalizeWorkSettings, roleLabel, roleRateFor } from "@/lib/work";
import {
  addPayBonusForOwner,
  deletePayBonusForOwner,
  loadPayBonusesView,
  loadWorkSettings,
  saveWorkSettingsForOwner,
  setRoleRateForOwner,
} from "@/lib/work-actions";
import type { PayBonus, PayBonusKind, RolePayRates, Staff, WorkSettings } from "@/lib/types";
import type { PosCtx } from "../ctx";

interface BonusDraft {
  name: string;
  amount: string;
  kind: PayBonusKind;
}

const EMPTY_BONUS: BonusDraft = { name: "", amount: "", kind: "bonus" };

function dec(v: number): string {
  return String(Math.round(v * 100) / 100).replace(".", ",");
}

function parseDec(text: string): number | null {
  const s = String(text ?? "").trim().replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function kindBadge(kind: PayBonusKind): "emerald" | "blue" | "rose" {
  if (kind === "penalty") return "rose";
  if (kind === "allowance") return "blue";
  return "emerald";
}

export function PlacePanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, staffList, toast } = pos;
  const isOwner = canEditPay(staff);
  const allowed = canOpenPlace(staff);

  const [settings, setSettings] = useState<WorkSettings>(() => normalizeWorkSettings(null));
  const [bonusList, setBonusList] = useState<PayBonus[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Formularze (tylko właściciel)
  const [sellerRateText, setSellerRateText] = useState("0");
  const [managerRateText, setManagerRateText] = useState("0");
  const [maxBreaksText, setMaxBreaksText] = useState("2");
  const [maxMinutesText, setMaxMinutesText] = useState("30");
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [dailyHoursText, setDailyHoursText] = useState("8");
  const [multText, setMultText] = useState("1,5");
  const [poolHoursText, setPoolHoursText] = useState("10");
  const [bonusDrafts, setBonusDrafts] = useState<Record<string, BonusDraft>>({});

  const load = useCallback(async () => {
    try {
      const [ws, bonusView] = await Promise.all([
        loadWorkSettings(backend, store.id),
        loadPayBonusesView(staff, backend, store.id, staffList),
      ]);
      setSettings(ws);
      setBonusList(bonusView.detailed ?? []);
      setSellerRateText(fmtPlnPlain(ws.roleRates.seller));
      setManagerRateText(fmtPlnPlain(ws.roleRates.manager));
      setMaxBreaksText(String(ws.maxBreaksPerShift));
      setMaxMinutesText(String(ws.maxBreakMinutes));
      setSplitEnabled(ws.splitWorkEnabled);
      setDailyHoursText(dec(ws.dailyMaxMinutes / 60));
      setMultText(dec(ws.overtimeMultiplierPercent / 100));
      setPoolHoursText(dec(ws.weeklyOvertimePoolMinutes / 60));
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Nie udało się wczytać danych płac.");
    } finally {
      setLoaded(true);
    }
  }, [backend, store.id, staff, staffList]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const paidStaff = useMemo(() => {
    const order: Record<Staff["role"], number> = { owner: 0, manager: 1, seller: 2, viewer: 3 };
    return staffList
      .filter((s) => s.role === "seller" || s.role === "manager")
      .sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name, "pl"));
  }, [staffList]);
  const sellers = paidStaff.filter((s) => s.role === "seller");
  const managers = paidStaff.filter((s) => s.role === "manager");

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

  const saveWork = () =>
    run(async () => {
      const b = Number(maxBreaksText);
      const m = Number(maxMinutesText);
      if (!Number.isFinite(b) || !Number.isInteger(b) || b < 0 || b > 20) throw new Error("Liczba przerw na zmianę musi być liczbą całkowitą od 0 do 20.");
      if (!Number.isFinite(m) || !Number.isInteger(m) || m < 0 || m > 720) throw new Error("Łączny czas przerw musi być liczbą minut od 0 do 720.");
      const dailyH = parseDec(dailyHoursText);
      if (dailyH === null || dailyH < 0 || dailyH > 24) throw new Error("Dzienny limit godzin musi być liczbą od 0 do 24 (0 = bez limitu).");
      const mult = parseDec(multText);
      if (mult === null || mult < 1 || mult > 5) throw new Error("Mnożnik nadgodzin musi być liczbą od 1 do 5 (np. 1,5).");
      const poolH = parseDec(poolHoursText);
      if (poolH === null || poolH < 0 || poolH > 100) throw new Error("Tygodniowa pula nadgodzin musi być liczbą od 0 do 100 godzin (0 = bez nadgodzin).");
      await saveWorkSettingsForOwner(staff, backend, store.id, {
        maxBreaksPerShift: b,
        maxBreakMinutes: m,
        splitWorkEnabled: splitEnabled,
        dailyMaxMinutes: Math.round(dailyH * 60),
        overtimeMultiplierPercent: Math.round(mult * 100),
        weeklyOvertimePoolMinutes: Math.round(poolH * 60),
        roleRates: settings.roleRates,
      });
    }, "Ustawienia pracy zapisane.");

  const saveRates = () =>
    run(async () => {
      const seller = parsePln(sellerRateText);
      const manager = parsePln(managerRateText);
      if (seller === null) throw new Error("Podaj poprawną stawkę kasjera, np. 28,50.");
      if (manager === null) throw new Error("Podaj poprawną stawkę menedżera, np. 35,00.");
      const cur: RolePayRates = settings.roleRates;
      if (seller === cur.seller && manager === cur.manager) throw new Error("Stawki się nie zmieniły.");
      if (seller !== cur.seller) await setRoleRateForOwner(staff, backend, store.id, "seller", seller);
      if (manager !== cur.manager) await setRoleRateForOwner(staff, backend, store.id, "manager", manager);
    }, "Stawki ról zapisane.");

  function addBonus(targetId: string) {
    const draft = bonusDrafts[targetId] ?? EMPTY_BONUS;
    const amount = parsePln(draft.amount);
    if (amount === null || amount <= 0) {
      setError("Podaj poprawną kwotę premii, dodatku albo kary, np. 50,00.");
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
      setBonusDrafts((d) => ({ ...d, [targetId]: { ...EMPTY_BONUS, kind: draft.kind } }));
    }, `${BONUS_KIND_LABEL[draft.kind]} dodana.`);
  }

  function removeBonus(bonus: PayBonus) {
    void run(async () => {
      await deletePayBonusForOwner(staff, backend, bonus.id);
    }, `${BONUS_KIND_LABEL[bonus.kind]} usunięta.`);
  }

  if (!allowed) {
    return (
      <Card>
        <EmptyState icon={<Lock className="h-10 w-10" />} title="Brak dostępu do płac" text="Płace widzi tylko właściciel i menedżer." />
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Płace</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {isOwner
              ? "Ustawienia pracy, dzienny limit, nadgodziny, stawki ról oraz premie, dodatki i kary finansowe."
              : "Tylko odczyt: stawki kasjerów i menedżerów oraz ustawienia pracy. Stawki, premie i kary zmienia właściciel."}
          </p>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Ustawienia pracy (limity przerw, limit dzienny, nadgodziny) */}
      {isOwner ? (
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <Coffee className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-extrabold text-slate-900">Ustawienia pracy, limitów i nadgodzin</div>
              <div className="text-xs font-medium text-slate-500">
                Dotyczą wszystkich pracowników i menedżerów. Czas przerwy nie liczy się do czasu pracy. Właściciel nie ma płacy ani limitów.
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Liczba przerw na zmianę</span>
                  <Input type="number" min={0} max={20} step={1} value={maxBreaksText} onChange={(e) => setMaxBreaksText(e.target.value)} className="h-11 text-sm font-bold" />
                  <span className="mt-1 block text-xs text-slate-500">0 = brak przerw, np. 2 przerwy na zmianę.</span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Łączny czas przerw (minuty)</span>
                  <Input type="number" min={0} max={720} step={1} value={maxMinutesText} onChange={(e) => setMaxMinutesText(e.target.value)} className="h-11 text-sm font-bold" />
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
                      className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors", splitEnabled ? "bg-emerald-600" : "bg-slate-300")}
                    >
                      <span className={cx("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", splitEnabled ? "left-6" : "left-1")} />
                    </button>
                  </label>
                  <span className="mt-1.5 text-xs text-slate-500">
                    {splitEnabled
                      ? "Włączona: praca może być rozbita na kilka odcinków w zmianie; po zamknięciu się sumuje."
                      : "Wyłączona: jeden odcinek od Startu do Końca pracy."}
                  </span>
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Dzienny limit godzin (na osobę)</span>
                  <div className="flex items-center gap-1.5">
                    <Input inputMode="decimal" value={dailyHoursText} onChange={(e) => setDailyHoursText(e.target.value.replace(/[^\d.,]/g, ""))} className="h-11 text-sm font-bold" />
                    <span className="text-sm font-semibold text-slate-500">godz.</span>
                  </div>
                  <span className="mt-1 block text-xs text-slate-500">Np. 8 godzin. Po limicie praca się zatrzymuje, chyba że menedżer zleci nadgodziny. 0 = bez limitu.</span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Mnożnik nadgodzin</span>
                  <div className="flex items-center gap-1.5">
                    <Input inputMode="decimal" value={multText} onChange={(e) => setMultText(e.target.value.replace(/[^\d.,]/g, ""))} className="h-11 text-sm font-bold" />
                    <span className="text-sm font-semibold text-slate-500">×</span>
                  </div>
                  <span className="mt-1 block text-xs text-slate-500">Stawka zwykła × mnożnik, np. 1,5 = o 50% więcej za godzinę nadgodzin.</span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Tygodniowa pula nadgodzin (wspólna dla wszystkich)</span>
                  <div className="flex items-center gap-1.5">
                    <Input inputMode="decimal" value={poolHoursText} onChange={(e) => setPoolHoursText(e.target.value.replace(/[^\d.,]/g, ""))} className="h-11 text-sm font-bold" />
                    <span className="text-sm font-semibold text-slate-500">godz.</span>
                  </div>
                  <span className="mt-1 block text-xs text-slate-500">Np. 10 godzin nadgodzin tygodniowo do podziału między wszystkich pracowników (tydzień od poniedziałku). Menedżer dzieli tę pulę; zlecenia oczekujące rezerwują godziny, a odrzucone wracają do puli. 0 = bez nadgodzin.</span>
                </label>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-start gap-1.5 text-xs font-medium text-slate-500">
                  <Timer className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Dzienny limit liczy się na osobę i na dzień. Po jego osiągnięciu dalszy czas to nadgodziny tylko w ramach zaakceptowanego zlecenia menedżera; bez zlecenia nowy czas nie jest liczony. Menedżer dzieli wspólną pulę tygodniową między pracowników, a zlecenia czekają na akceptację pracownika (brak decyzji przez 24 h = automatyczna akceptacja).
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
            Przerwy: <span className="font-bold text-slate-900">{settings.maxBreaksPerShift} na zmianę</span>, łącznie{" "}
            <span className="font-bold text-slate-900">{settings.maxBreakMinutes} min</span>
          </span>
          <span>
            Praca w odcinkach: <span className="font-bold text-slate-900">{settings.splitWorkEnabled ? "włączona" : "wyłączona"}</span>
          </span>
          <span>
            Dzienny limit:{" "}
            <span className="font-bold text-slate-900">{settings.dailyMaxMinutes > 0 ? `${dec(settings.dailyMaxMinutes / 60)} godz.` : "bez limitu"}</span>
          </span>
          <span>
            Nadgodziny: <span className="font-bold text-slate-900">×{dec(settings.overtimeMultiplierPercent / 100)}</span>, wspólna pula{" "}
            <span className="font-bold text-slate-900">{dec(settings.weeklyOvertimePoolMinutes / 60)} godz./tydzień</span>
          </span>
        </Card>
      )}

      {/* Stawki ról */}
      <Card className="p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <Wallet className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-extrabold text-slate-900">Stawki godzinowe ról</div>
            <div className="text-xs font-medium text-slate-500">
              Jedna stawka dla wszystkich kasjerów i jedna dla wszystkich menedżerów. Właściciel nie ma płacy.
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(
                [
                  { role: "seller" as const, label: "Kasjer (sprzedawca)", text: sellerRateText, set: setSellerRateText, saved: settings.roleRates.seller },
                  { role: "manager" as const, label: "Menedżer", text: managerRateText, set: setManagerRateText, saved: settings.roleRates.manager },
                ]
              ).map((r) => (
                <div key={r.role} className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{r.label}</div>
                  {isOwner ? (
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={r.text}
                        onChange={(e) => r.set(e.target.value.replace(/[^\d.,]/g, ""))}
                        placeholder="np. 28,50"
                        aria-label={r.label}
                        className="h-11 w-28 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-base font-extrabold text-slate-900 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                      />
                      <span className="text-sm font-semibold text-slate-500">zł/h</span>
                    </div>
                  ) : (
                    <div className="mt-1 text-lg font-extrabold text-slate-900">
                      {r.saved > 0 ? `${fmtPln(r.saved)}/h` : "nie ustalono"}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {isOwner ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium text-slate-500">Stawka obowiązuje wszystkich z daną rolą i jest używana w raportach zmiany oraz w wypłatach.</div>
                <Btn onClick={saveRates} disabled={busy}>
                  {busy ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Zapisz stawki
                </Btn>
              </div>
            ) : (
              <div className="mt-3 text-xs font-medium text-slate-500">Stawki zmienia tylko właściciel.</div>
            )}
          </div>
        </div>
      </Card>

      {/* Premie, dodatki i kary – tylko właściciel */}
      {isOwner ? (
        <>
          <div className="pt-1">
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Premie, dodatki i kary finansowe</h2>
            <p className="text-xs font-medium text-slate-500">
              Przypisane do konkretnej osoby, z kwotą i krótkim powodem. Premie i dodatki dodają do wypłaty, kary odejmują.
            </p>
          </div>
          {[
            { title: "Sprzedawcy (stawka kasjera)", list: sellers, rate: roleRateFor(settings, "seller") },
            { title: "Menedżerowie (stawka menedżera)", list: managers, rate: roleRateFor(settings, "manager") },
          ].map((group) => (
            <div key={group.title} className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 px-1">
                <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-500">{group.title}</h3>
                <Badge color="slate">{group.rate > 0 ? `${fmtPln(group.rate)}/h` : "brak stawki"}</Badge>
              </div>
              {group.list.length === 0 ? (
                <Card className="px-5 py-4 text-sm text-slate-500">Brak osób w tej roli.</Card>
              ) : (
                group.list.map((s) => {
                  const bonuses = bonusList.filter((b) => b.staffId === s.id);
                  const net = bonusesTotalFor(bonuses, s.id);
                  const draft = bonusDrafts[s.id] ?? EMPTY_BONUS;
                  return (
                    <Card key={s.id} className="overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-base font-extrabold text-slate-900">{s.name}</div>
                          <Badge color={s.role === "seller" ? "blue" : "violet"}>{roleLabel(s.role)}</Badge>
                          {s.id === staff.id ? <Badge color="amber">Twoje konto</Badge> : null}
                        </div>
                        <Badge color={net > 0 ? "emerald" : net < 0 ? "rose" : "slate"}>
                          Razem netto: {net > 0 ? "+" : ""}
                          {fmtPln(net)}
                        </Badge>
                      </div>
                      {bonuses.length === 0 ? (
                        <div className="px-5 py-3.5 text-sm text-slate-500">Brak premii, dodatków i kar.</div>
                      ) : (
                        <ul className="divide-y divide-slate-100">
                          {bonuses.map((b) => (
                            <li key={b.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                              <div className="min-w-0">
                                <div className="truncate text-sm font-bold text-slate-900">{b.name}</div>
                                <div className="mt-0.5">
                                  <Badge color={kindBadge(b.kind)}>{BONUS_KIND_LABEL[b.kind]}</Badge>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className={cx("text-sm font-extrabold", b.kind === "penalty" ? "text-rose-600" : "text-emerald-700")}>
                                  {b.kind === "penalty" ? "−" : "+"}
                                  {fmtPln(b.amount)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeBonus(b)}
                                  disabled={busy}
                                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                  aria-label={`Usuń: ${b.name}`}
                                  title="Usuń"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 p-3 sm:grid-cols-[1.3fr_0.6fr_0.6fr_auto]">
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) => setBonusDrafts((d) => ({ ...d, [s.id]: { ...draft, name: e.target.value } }))}
                          placeholder="Powód, np. premia za sprzedaż / spóźnienie"
                          maxLength={80}
                          aria-label={`Opis: ${s.name}`}
                          className="h-10 min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={draft.amount}
                          onChange={(e) => setBonusDrafts((d) => ({ ...d, [s.id]: { ...draft, amount: e.target.value.replace(/[^\d.,]/g, "") } }))}
                          placeholder="Kwota zł"
                          aria-label={`Kwota: ${s.name}`}
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-right text-sm font-bold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                        />
                        <select
                          value={draft.kind}
                          onChange={(e) => setBonusDrafts((d) => ({ ...d, [s.id]: { ...draft, kind: e.target.value as PayBonusKind } }))}
                          aria-label={`Rodzaj: ${s.name}`}
                          className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-emerald-500"
                        >
                          <option value="bonus">Premia</option>
                          <option value="allowance">Dodatek</option>
                          <option value="penalty">Kara</option>
                        </select>
                        <Btn size="sm" className="h-10" onClick={() => addBonus(s.id)} disabled={busy}>
                          <Plus className="h-4 w-4" /> Dodaj
                        </Btn>
                      </div>
                    </Card>
                  );
                })
              )}
            </div>
          ))}
          <div className="inline-flex items-start gap-1.5 px-1 text-xs font-medium text-slate-500">
            <Gift className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Właściciel nie ma płacy i nie jest na tych listach. Kwoty netto zobaczysz w zakładce „Wypłaty”.
          </div>
        </>
      ) : (
        <Card className="flex items-start gap-3 px-5 py-4 text-sm text-slate-600">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div>
            Listę premii, dodatków i kar, ich opisy i kwoty widzi tylko właściciel. W zakładce „Wypłaty” widzisz ich sumę dla pracowników i siebie.
          </div>
        </Card>
      )}
    </div>
  );
}
