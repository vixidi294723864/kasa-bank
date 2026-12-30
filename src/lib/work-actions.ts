// Zmiana i praca: operacje zapisu z egzekwowaniem uprawnień po stronie danych.
// - zmianę otwiera/zamyka i raport oddaje właściciel lub menedżer,
// - raport zatwierdza/odrzuca tylko właściciel,
// - pracę i przerwy może rozpocząć/kończyć właściciel, menedżer i sprzedawca (dla siebie),
// - stawki, premie i ustawienia pracy (limity przerw, praca w odcinkach) zmienia tylko właściciel.
import type { Backend } from "./backend";
import { newId } from "./ids";
import {
  assertCanEditPay,
  assertCanManageShift,
  assertCanOperateWork,
  assertCanReviewShiftReport,
  canViewPayRow,
  PAY_VIEW_MESSAGE,
} from "./permissions";
import { round2 } from "./money";
import {
  autoCloseWorkAt,
  breakBlockedReason,
  canStartWork,
  canTakeBreak,
  isOnBreak,
  computeShiftReport,
  normalizeWorkSettings,
  payForHours,
  reportDueAt,
} from "./work";
import type {
  PayBonus,
  PayRate,
  Shift,
  ShiftReport,
  ShiftReportStatus,
  ShiftWorkEntry,
  Staff,
  WorkSettings,
} from "./types";
export const WORK_SETTINGS_KEY = "work_settings";

export type WorkActor = Pick<Staff, "id" | "name" | "role">;

export async function loadWorkSettings(backend: Backend, storeId: string): Promise<WorkSettings> {
  return normalizeWorkSettings(await backend.getSetting(storeId, WORK_SETTINGS_KEY));
}

/** Zapis ustawień pracy (właściciel). */
export async function saveWorkSettingsForOwner(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  settings: unknown,
): Promise<WorkSettings> {
  assertCanEditPay(actor);
  const clean = normalizeWorkSettings(settings);
  await backend.saveSetting(storeId, WORK_SETTINGS_KEY, clean);
  return clean;
}

async function openShiftOf(backend: Backend, storeId: string): Promise<Shift | null> {
  const shifts = await backend.listShifts(storeId);
  return shifts.filter((s) => !s.closedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0] ?? null;
}

function cloneWork(work: ShiftWorkEntry[]): ShiftWorkEntry[] {
  return work.map((e) => ({ ...e, segments: e.segments.map((s) => ({ ...s })), breaks: e.breaks.map((b) => ({ ...b })) }));
}

/** Otwiera zmianę (właściciel/menedżer). Jedna otwarta zmiana na raz. */
export async function openShiftFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanManageShift(actor);
  const existing = await openShiftOf(backend, storeId);
  if (existing) throw new Error("Zmiana jest już otwarta – najpierw ją zamknij.");
  const shift: Shift = {
    id: newId("shf"),
    storeId,
    openedAt: now.toISOString(),
    openedById: actor.id,
    openedByName: actor.name,
    closedAt: null,
    closedById: null,
    closedByName: null,
    work: [],
    report: null,
  };
  await backend.saveShift(shift);
  return shift;
}

/** Start pracy (pierwszy odcinek albo kolejny, gdy praca w odcinkach jest włączona). */
export async function startWorkFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanOperateWork(actor);
  const shift = await openShiftOf(backend, storeId);
  if (!shift) throw new Error("Brak otwartej zmiany – menedżer musi najpierw otworzyć zmianę.");
  const settings = await loadWorkSettings(backend, storeId);
  const check = canStartWork(shift, actor.id, settings);
  if (!check.ok) throw new Error(check.reason ?? "Nie można teraz rozpocząć pracy.");
  const iso = now.toISOString();
  const work = cloneWork(shift.work);
  const entry = work.find((e) => e.staffId === actor.id);
  if (entry) {
    entry.ended = false;
    entry.endedAt = null;
    entry.segments.push({ start: iso, end: null });
  } else {
    work.push({
      staffId: actor.id,
      staffName: actor.name,
      role: actor.role,
      segments: [{ start: iso, end: null }],
      breaks: [],
      ended: false,
      endedAt: null,
    });
  }
  const next: Shift = { ...shift, work };
  await backend.saveShift(next);
  return next;
}

/** Start przerwy (wg limitów właściciela: liczba przerw i łączny czas). */
export async function startBreakFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanOperateWork(actor);
  const shift = await openShiftOf(backend, storeId);
  if (!shift) throw new Error("Brak otwartej zmiany – menedżer musi najpierw otworzyć zmianę.");
  const settings = await loadWorkSettings(backend, storeId);
  const work = cloneWork(shift.work);
  const entry = work.find((e) => e.staffId === actor.id) ?? null;
  const nowMs = now.getTime();
  const blocked = breakBlockedReason(entry, settings, nowMs);
  if (!entry) throw new Error(blocked ?? "Nie można teraz wziąć przerwy.");
  if (isOnBreak(entry)) throw new Error("Jesteś już na przerwie – najpierw kliknij Wracam.");
  if (!canTakeBreak(entry, settings, nowMs)) throw new Error(blocked ?? "Nie można teraz wziąć przerwy.");
  entry.breaks.push({ start: now.toISOString(), end: null });
  const next: Shift = { ...shift, work };
  await backend.saveShift(next);
  return next;
}

/** Powrót z przerwy („Wracam”). */
export async function endBreakFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanOperateWork(actor);
  const shift = await openShiftOf(backend, storeId);
  if (!shift) throw new Error("Brak otwartej zmiany.");
  const work = cloneWork(shift.work);
  const entry = work.find((e) => e.staffId === actor.id) ?? null;
  const open = entry?.breaks.find((b) => !b.end);
  if (!entry || !open) throw new Error("Nie jesteś na przerwie.");
  open.end = now.toISOString();
  const next: Shift = { ...shift, work };
  await backend.saveShift(next);
  return next;
}

/** Koniec pracy („Koniec pracy”). Zamyka otwartą przerwę i odcinek pracy. */
export async function endWorkFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanOperateWork(actor);
  const shift = await openShiftOf(backend, storeId);
  if (!shift) throw new Error("Brak otwartej zmiany.");
  const work = cloneWork(shift.work);
  const entry = work.find((e) => e.staffId === actor.id) ?? null;
  if (!entry || !entry.segments.some((s) => !s.end)) throw new Error("Praca nie jest rozpoczęta.");
  const iso = now.toISOString();
  entry.breaks = entry.breaks.map((b) => (b.end ? b : { ...b, end: iso }));
  entry.segments = entry.segments.map((s) => (s.end ? s : { ...s, end: iso }));
  entry.ended = true;
  entry.endedAt = iso;
  const next: Shift = { ...shift, work };
  await backend.saveShift(next);
  return next;
}

/**
 * Zamyka zmianę (właściciel/menedżer): automatycznie kończy pracę wszystkich obecnych,
 * liczy raport zmiany i zapisuje go jako szkic do oddania.
 */
export async function closeShiftFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanManageShift(actor);
  const shift = await openShiftOf(backend, storeId);
  if (!shift) throw new Error("Nie ma otwartej zmiany.");
  const iso = now.toISOString();
  const work = autoCloseWorkAt(shift.work, iso);
  const [receipts, refunds, coupons] = await Promise.all([
    backend.listReceipts(storeId),
    backend.listRefunds(storeId),
    backend.listCoupons(storeId),
  ]);
  const report = computeShiftReport({
    shift: { openedAt: shift.openedAt, work },
    closedAt: iso,
    receipts,
    refunds,
    coupons,
  });
  const next: Shift = {
    ...shift,
    work,
    closedAt: iso,
    closedById: actor.id,
    closedByName: actor.name,
    report,
  };
  await backend.saveShift(next);
  return next;
}

/** Oddanie raportu (właściciel/menedżer) z ewentualną korektą godzin i notatki. */
export async function submitReportFor(
  actor: WorkActor,
  backend: Backend,
  shift: Shift,
  edits: { hours?: Record<string, number>; note?: string },
  now: Date = new Date(),
): Promise<Shift> {
  assertCanManageShift(actor);
  if (!shift.closedAt || !shift.report) throw new Error("Raport powstaje dopiero po zamknięciu zmiany.");
  const report = shift.report;
  if (report.status !== "draft" && report.status !== "rejected") {
    throw new Error("Ten raport został już oddany – nie można go teraz zmienić.");
  }
  const staff = report.staff.map((row) => {
    const raw = edits.hours?.[row.staffId];
    let hours = row.hours;
    if (raw !== undefined) {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 48) {
        throw new Error(`Godziny pracownika ${row.staffName} muszą być liczbą od 0 do 48.`);
      }
      hours = round2(n);
    }
    return { ...row, hours };
  });
  const totalHours = round2(staff.reduce((s, r) => s + Math.max(0, r.hours), 0));
  const iso = now.toISOString();
  const nextReport: ShiftReport = {
    ...report,
    staff,
    totalHours,
    note: String(edits.note ?? report.note ?? "").trim().slice(0, 1000),
    status: "submitted",
    submittedAt: iso,
    dueAt: reportDueAt(iso),
    reviewedAt: null,
    reviewedBy: null,
    rejectReason: null,
  };
  const next: Shift = { ...shift, report: nextReport };
  await backend.saveShift(next);
  return next;
}

/** Zatwierdzenie albo odrzucenie raportu (tylko właściciel). Odrzucenie wymaga powodu. */
export async function reviewReportFor(
  actor: WorkActor,
  backend: Backend,
  shift: Shift,
  decision: Extract<ShiftReportStatus, "approved" | "rejected">,
  reason: string = "",
  now: Date = new Date(),
): Promise<Shift> {
  assertCanReviewShiftReport(actor);
  const report = shift.report;
  if (!report) throw new Error("Ta zmiana nie ma jeszcze raportu.");
  if (report.status !== "submitted") throw new Error("Ten raport nie czeka na decyzję.");
  const cleanReason = String(reason ?? "").trim().slice(0, 500);
  if (decision === "rejected" && cleanReason.length < 2) throw new Error("Podaj powód odrzucenia raportu.");
  const iso = now.toISOString();
  const nextReport: ShiftReport = {
    ...report,
    status: decision,
    reviewedAt: iso,
    reviewedBy: actor.name,
    rejectReason: decision === "rejected" ? cleanReason : null,
  };
  const next: Shift = { ...shift, report: nextReport };
  await backend.saveShift(next);
  return next;
}

/* ------------------------------ płace ------------------------------ */

/** Ustawia stawkę godzinową pracownika (tylko właściciel). Stawka w groszach za godzinę. */
export async function setPayRateForOwner(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  staffId: string,
  hourlyRate: number,
  now: Date = new Date(),
): Promise<PayRate> {
  assertCanEditPay(actor);
  const rate = Math.round(Number(hourlyRate));
  if (!Number.isFinite(rate) || rate < 0 || rate > 100_000_000) throw new Error("Podaj poprawną stawkę godzinową (0 zł lub więcej).");
  const existing = (await backend.listPayRates(storeId)).find((r) => r.staffId === staffId);
  const next: PayRate = {
    id: existing?.id ?? `pay_${storeId}_${staffId}`,
    storeId,
    staffId,
    hourlyRate: rate,
    updatedAt: now.toISOString(),
  };
  await backend.savePayRate(next);
  return next;
}

/** Dodaje premię albo dodatek (tylko właściciel). */
export async function addPayBonusForOwner(
  actor: WorkActor,
  backend: Backend,
  input: { storeId: string; staffId: string; name: string; amount: number; kind: "bonus" | "allowance" },
  now: Date = new Date(),
): Promise<PayBonus> {
  assertCanEditPay(actor);
  const name = String(input.name ?? "").trim();
  if (name.length < 2) throw new Error("Podaj nazwę premii albo dodatku (min. 2 znaki).");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę premii albo dodatku, np. 50,00.");
  const bonus: PayBonus = {
    id: newId("bon"),
    storeId: input.storeId,
    staffId: input.staffId,
    name: name.slice(0, 80),
    amount,
    kind: input.kind === "allowance" ? "allowance" : "bonus",
    createdAt: now.toISOString(),
  };
  await backend.savePayBonus(bonus);
  return bonus;
}

/** Usuwa premię albo dodatek (tylko właściciel). */
export async function deletePayBonusForOwner(
  actor: WorkActor,
  backend: Backend,
  bonusId: string,
): Promise<void> {
  assertCanEditPay(actor);
  await backend.deletePayBonus(bonusId);
}

/** Wyliczenie płacy pracownika (z pilnowaniem, kto może zobaczyć czyj wiersz). */
export function assertPayRowVisible(
  actor: WorkActor,
  target: Pick<Staff, "id" | "role">,
): void {
  if (!canViewPayRow(actor, target)) throw new Error(PAY_VIEW_MESSAGE);
}

/** Płaca z godzin i stawki (pomocniczo dla UI). */
export function payDisplay(hours: number, rate: number, bonusesTotal: number) {
  return payForHours(hours, rate, bonusesTotal);
}
