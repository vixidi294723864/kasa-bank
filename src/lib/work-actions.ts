// Zmiana i praca: operacje zapisu z egzekwowaniem uprawnień po stronie danych.
// - zmianę otwiera/zamyka i raport oddaje właściciel lub menedżer,
// - raport zatwierdza/odrzuca tylko właściciel,
// - pracę i przerwy może rozpocząć/kończyć menedżer i sprzedawca (dla siebie); właściciel nie ma płacy i nie zaczyna pracy,
// - stawki ról, premie/dodatki/kary i ustawienia pracy (przerwy, limit dzienny, nadgodziny) zmienia tylko właściciel,
// - nadgodziny zleca menedżer lub właściciel z tygodniowej puli pracownika,
// - kasa działa tylko po otwarciu zmiany i po rozpoczęciu pracy (menedżer, sprzedawca); właściciel bez startu pracy.
import type { Backend } from "./backend";
import { newId } from "./ids";
import {
  assertCanEditPay,
  assertCanManageOvertime,
  assertCanManageShift,
  assertCanOperateWork,
  assertCanReviewShiftReport,
  canViewPayRow,
  OWNER_NO_PAY_MESSAGE,
  PAY_VIEW_MESSAGE,
} from "./permissions";
import { round2 } from "./money";
import {
  autoCloseWorkAt,
  breakBlockedReason,
  canStartWork,
  canTakeBreak,
  computeShiftReport,
  dayKeyOf,
  DEFAULT_WORK_SETTINGS,
  fmtHours,
  grantStatusNow,
  isOnBreak,
  isPaidRole,
  normalizeWorkSettings,
  PANEL_GATE_MESSAGES,
  payForHours,
  payForWork,
  poolRemainingMinutes,
  poolUsedMinutes,
  reportDueAt,
  roleRateFor,
  workGate,
  WORK_GATE_MESSAGES,
  type WorkGate,
} from "./work";
import type {
  OvertimeGrant,
  PayBonus,
  RolePayRates,
  Shift,
  ShiftReport,
  ShiftReportStatus,
  ShiftWorkEntry,
  Staff,
  WorkSettings,
} from "./types";
export const WORK_SETTINGS_KEY = "work_settings";
export const OVERTIME_GRANTS_KEY = "overtime_grants";

export type WorkActor = Pick<Staff, "id" | "name" | "role">;

export async function loadWorkSettings(backend: Backend, storeId: string): Promise<WorkSettings> {
  return normalizeWorkSettings(await backend.getSetting(storeId, WORK_SETTINGS_KEY));
}

/* ------------------------------ nadgodziny (zlecenia) ------------------------------ */

export function normalizeOvertimeGrants(raw: unknown): OvertimeGrant[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((r) => ({
      id: String(r.id ?? ""),
      storeId: String(r.storeId ?? ""),
      staffId: String(r.staffId ?? ""),
      day: String(r.day ?? ""),
      minutes: Math.max(0, Math.round(Number(r.minutes) || 0)),
      grantedById: String(r.grantedById ?? ""),
      grantedByName: String(r.grantedByName ?? ""),
      createdAt: String(r.createdAt ?? ""),
      status: (["pending", "accepted", "auto_accepted", "rejected"].includes(String(r.status)) ? r.status : "accepted") as OvertimeGrant["status"],
      decidedAt: r.decidedAt ? String(r.decidedAt) : null,
    }))
    .filter((g) => g.id && g.staffId && /^\d{4}-\d{2}-\d{2}$/.test(g.day) && g.minutes > 0);
}

/** Wczytuje zlecenia i rozlicza automatyczną akceptację po 24 h od zlecenia. */
export async function loadOvertimeGrants(backend: Backend, storeId: string, now: Date = new Date()): Promise<OvertimeGrant[]> {
  const nowMs = now.getTime();
  return normalizeOvertimeGrants(await backend.getSetting(storeId, OVERTIME_GRANTS_KEY)).map((g) => {
    const s = grantStatusNow(g, nowMs);
    return s === g.status ? g : { ...g, status: s, decidedAt: g.decidedAt ?? (s === "auto_accepted" ? new Date(Date.parse(g.createdAt) + 24 * 60 * 60 * 1000).toISOString() : null) };
  });
}

/**
 * Brama całego panelu dla menedżera: gdy nie pracuje (nie zaczął pracy, skończył, przerwa,
 * brak zmiany), nie może korzystać z panelu. Właściciel zawsze może. Zwraca null albo komunikat.
 */
export async function panelGateMessageFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<string | null> {
  if (actor.role !== "manager") return null;
  const gate = await getWorkGateFor(backend, storeId, actor, now);
  if (gate.ok) return null;
  if (gate.reason === WORK_GATE_MESSAGES.noShift) return PANEL_GATE_MESSAGES.noShift;
  if (gate.reason === WORK_GATE_MESSAGES.notStarted) return PANEL_GATE_MESSAGES.notStarted;
  if (gate.reason === WORK_GATE_MESSAGES.ended) return PANEL_GATE_MESSAGES.ended;
  if (gate.reason === WORK_GATE_MESSAGES.onBreak) return PANEL_GATE_MESSAGES.onBreak;
  if (gate.reason === WORK_GATE_MESSAGES.dailyLimit) return PANEL_GATE_MESSAGES.dailyLimit;
  return PANEL_GATE_MESSAGES.noAccess;
}

/** Strażnik warstwy danych dla panelu menedżera (rzuca komunikat, gdy menedżer nie pracuje). */
export async function assertCanUsePanelFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<void> {
  const msg = await panelGateMessageFor(actor, backend, storeId, now);
  if (msg) throw new Error(msg);
}

/**
 * Zlecenie nadgodzin (menedżer/właściciel) ze wspólnej tygodniowej puli.
 * Nowe zlecenie jest „oczekujące” – rezerwuje pulę, a nadgodziny działają po akceptacji pracownika
 * (albo automatycznie po 24 h). Menedżer zleca tylko, gdy sam pracuje; właściciel zawsze.
 */
export async function addOvertimeGrantFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  input: { staffId: string; hours?: number; minutes?: number; day?: string },
  now: Date = new Date(),
): Promise<OvertimeGrant> {
  assertCanManageOvertime(actor);
  const staffList = await backend.listStaff(storeId);
  const target = staffList.find((s) => s.id === input.staffId);
  if (!target) throw new Error("Nie znaleziono pracownika.");
  if (!isPaidRole(target.role)) throw new Error(OWNER_NO_PAY_MESSAGE);
  const minutes = input.hours !== undefined ? Math.round(Number(input.hours) * 60) : Math.round(Number(input.minutes));
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 720) {
    throw new Error("Podaj liczbę godzin nadgodzin od 0,25 do 12 (np. 2,5).");
  }
  const day = input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : dayKeyOf(now.getTime());
  const settings = await loadWorkSettings(backend, storeId);
  if (settings.weeklyOvertimePoolMinutes <= 0) {
    throw new Error("Właściciel nie ustawił puli nadgodzin (0 godz. tygodniowo).");
  }
  // Menedżer zleca nadgodziny tylko, gdy sam pracuje na otwartej zmianie (właściciel zawsze).
  if (actor.role === "manager") await assertCanUsePanelFor(actor, backend, storeId, now);
  const grants = await loadOvertimeGrants(backend, storeId, now);
  const remaining = poolRemainingMinutes(grants, target.id, day, settings, now.getTime());
  if (remaining <= 0) throw new Error("Wspólna pula nadgodzin na ten tydzień jest wyczerpana.");
  if (minutes > remaining) throw new Error(`Zostało tylko ${fmtHours(remaining / 60)} wspólnej puli nadgodzin w tym tygodniu.`);
  const grant: OvertimeGrant = {
    id: newId("otg"),
    storeId,
    staffId: target.id,
    day,
    minutes,
    grantedById: actor.id,
    grantedByName: actor.name,
    createdAt: now.toISOString(),
    status: "pending",
    decidedAt: null,
  };
  await backend.saveSetting(storeId, OVERTIME_GRANTS_KEY, [...grants, grant]);
  return grant;
}

/**
 * Decyzja pracownika o zleconych nadgodzinach: akceptacja albo odrzucenie.
 * Odrzucone nadgodziny nie obowiązują, a ich godziny wracają do wspólnej puli.
 */
export async function respondOvertimeGrantFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  grantId: string,
  accept: boolean,
  now: Date = new Date(),
): Promise<OvertimeGrant> {
  if (!isPaidRole(actor.role)) throw new Error(OWNER_NO_PAY_MESSAGE);
  const grants = await loadOvertimeGrants(backend, storeId, now);
  const idx = grants.findIndex((g) => g.id === grantId);
  if (idx < 0) throw new Error("Nie znaleziono zlecenia nadgodzin.");
  const g = grants[idx];
  if (g.staffId !== actor.id) throw new Error("Możesz zdecydować tylko o swoich nadgodzinach.");
  if (grantStatusNow(g, now.getTime()) !== "pending") throw new Error("To zlecenie zostało już rozliczone.");
  const next: OvertimeGrant = { ...g, status: accept ? "accepted" : "rejected", decidedAt: now.toISOString() };
  const all = grants.map((x, i) => (i === idx ? next : x));
  await backend.saveSetting(storeId, OVERTIME_GRANTS_KEY, all);
  return next;
}

/** Cofnięcie zlecenia nadgodzin (menedżer/właściciel). */
export async function removeOvertimeGrantFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  grantId: string,
  now: Date = new Date(),
): Promise<void> {
  assertCanManageOvertime(actor);
  if (actor.role === "manager") await assertCanUsePanelFor(actor, backend, storeId, now);
  const grants = await loadOvertimeGrants(backend, storeId, now);
  const next = grants.filter((g) => g.id !== grantId);
  if (next.length === grants.length) throw new Error("Nie znaleziono zlecenia nadgodzin.");
  await backend.saveSetting(storeId, OVERTIME_GRANTS_KEY, next);
}

/* ------------------------------ ustawienia i stawki (właściciel) ------------------------------ */

/** Zapis ustawień pracy i płac (właściciel). */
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

/** Ustawia stawkę godzinową dla roli (właściciel). Jedna stawka dla wszystkich kasjerów, jedna dla menedżerów. */
export async function setRoleRateForOwner(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  role: "seller" | "manager",
  hourlyRate: number,
): Promise<WorkSettings> {
  assertCanEditPay(actor);
  if (role !== "seller" && role !== "manager") throw new Error("Stawkę można ustawić tylko dla kasjera albo menedżera.");
  const rate = Math.round(Number(hourlyRate));
  if (!Number.isFinite(rate) || rate < 0 || rate > 100_000_000) throw new Error("Podaj poprawną stawkę godzinową (0 zł lub więcej).");
  const current = await loadWorkSettings(backend, storeId);
  const roleRates: RolePayRates = { ...current.roleRates, [role]: rate };
  const next: WorkSettings = { ...current, roleRates };
  await backend.saveSetting(storeId, WORK_SETTINGS_KEY, next);
  return next;
}

/* ------------------------------ zmiana ------------------------------ */

async function openShiftOf(backend: Backend, storeId: string): Promise<Shift | null> {
  const shifts = await backend.listShifts(storeId);
  return shifts.filter((s) => !s.closedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0] ?? null;
}

function cloneWork(work: ShiftWorkEntry[]): ShiftWorkEntry[] {
  return work.map((e) => ({ ...e, segments: e.segments.map((s) => ({ ...s })), breaks: e.breaks.map((b) => ({ ...b })) }));
}

/** Brama kasy dla danej osoby na teraz (używana przez UI i strażników). */
export async function getWorkGateFor(
  backend: Backend,
  storeId: string,
  actor: WorkActor,
  now: Date = new Date(),
): Promise<WorkGate> {
  const [shift, settings, grants] = await Promise.all([
    openShiftOf(backend, storeId),
    loadWorkSettings(backend, storeId),
    loadOvertimeGrants(backend, storeId),
  ]);
  return workGate(shift, actor, settings, grants, now.getTime());
}

/** Strażnik warstwy danych: rzuca czytelny komunikat, gdy osoba nie może teraz korzystać z kasy. */
export async function assertCanUseRegisterFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<void> {
  const gate = await getWorkGateFor(backend, storeId, actor, now);
  if (!gate.ok) throw new Error(gate.reason ?? "Nie możesz teraz korzystać z kasy.");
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

/** Start pracy (pierwszy odcinek albo kolejny, gdy praca w odcinkach jest włączona). Właściciel nie ma płacy. */
export async function startWorkFor(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  now: Date = new Date(),
): Promise<Shift> {
  assertCanOperateWork(actor);
  if (actor.role === "owner") throw new Error(OWNER_NO_PAY_MESSAGE + " Nie musisz rozpoczynać pracy, żeby korzystać z kasy.");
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
  if (actor.role === "owner") throw new Error(OWNER_NO_PAY_MESSAGE);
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
 * liczy raport zmiany (z dziennym limitem i nadgodzinami) i zapisuje go jako szkic do oddania.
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
  const [receipts, refunds, coupons, settings, grants] = await Promise.all([
    backend.listReceipts(storeId),
    backend.listRefunds(storeId),
    backend.listCoupons(storeId),
    loadWorkSettings(backend, storeId),
    loadOvertimeGrants(backend, storeId),
  ]);
  const report = computeShiftReport({
    shift: { openedAt: shift.openedAt, work },
    closedAt: iso,
    receipts,
    refunds,
    coupons,
    settings,
    grants,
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

/** Oddanie raportu (właściciel/menedżer) z ewentualną korektą godzin (zwykłe/nadgodziny) i notatki. */
export async function submitReportFor(
  actor: WorkActor,
  backend: Backend,
  shift: Shift, // raport oddaje się po zamknięciu zmiany (menedżer pracuje na następnej albo właściciel)
  edits: {
    hours?: Record<string, number>;
    regular?: Record<string, number>;
    overtime?: Record<string, number>;
    note?: string;
  },
  now: Date = new Date(),
): Promise<Shift> {
  assertCanManageShift(actor);
  if (!shift.closedAt || !shift.report) throw new Error("Raport powstaje dopiero po zamknięciu zmiany.");
  const report = shift.report;
  if (report.status !== "draft" && report.status !== "rejected") {
    throw new Error("Ten raport został już oddany – nie można go teraz zmienić.");
  }
  const staff = report.staff.map((row) => {
    const name = row.staffName || "pracownika";
    const rawRegular = edits.regular?.[row.staffId];
    const rawOvertime = edits.overtime?.[row.staffId];
    const rawHours = edits.hours?.[row.staffId];
    if (rawRegular !== undefined || rawOvertime !== undefined) {
      const baseRegular = rawRegular !== undefined ? Number(rawRegular) : row.regularHours ?? row.hours;
      const baseOvertime = rawOvertime !== undefined ? Number(rawOvertime) : row.overtimeHours ?? 0;
      if (!Number.isFinite(baseRegular) || baseRegular < 0 || baseRegular > 48) {
        throw new Error(`Godziny zwykłe pracownika ${name} muszą być liczbą od 0 do 48.`);
      }
      if (!Number.isFinite(baseOvertime) || baseOvertime < 0 || baseOvertime > 48) {
        throw new Error(`Nadgodziny pracownika ${name} muszą być liczbą od 0 do 48.`);
      }
      const regularHours = round2(baseRegular);
      const overtimeHours = round2(baseOvertime);
      return { ...row, regularHours, overtimeHours, hours: round2(regularHours + overtimeHours) };
    }
    if (rawHours !== undefined) {
      const n = Number(rawHours);
      if (!Number.isFinite(n) || n < 0 || n > 48) {
        throw new Error(`Godziny pracownika ${name} muszą być liczbą od 0 do 48.`);
      }
      const total = round2(n);
      const overtimeHours = round2(Math.min(row.overtimeHours ?? 0, total));
      const regularHours = round2(total - overtimeHours);
      return { ...row, regularHours, overtimeHours, hours: total };
    }
    // Starsze raporty bez podziału na zwykłe/nadgodziny.
    if (row.regularHours === undefined || row.overtimeHours === undefined) {
      const total = Math.max(0, Number(row.hours) || 0);
      return { ...row, regularHours: total, overtimeHours: 0, skippedHours: row.skippedHours ?? 0 };
    }
    return row;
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

/* ------------------------------ premie, dodatki, kary ------------------------------ */

/** Dodaje premię, dodatek albo karę (tylko właściciel). Właściciel nie ma płacy. */
export async function addPayBonusForOwner(
  actor: WorkActor,
  backend: Backend,
  input: { storeId: string; staffId: string; name: string; amount: number; kind: "bonus" | "allowance" | "penalty" },
  now: Date = new Date(),
): Promise<PayBonus> {
  assertCanEditPay(actor);
  const staffList = await backend.listStaff(input.storeId);
  const target = staffList.find((s) => s.id === input.staffId);
  if (!target) throw new Error("Nie znaleziono pracownika.");
  if (!isPaidRole(target.role)) throw new Error(OWNER_NO_PAY_MESSAGE);
  const name = String(input.name ?? "").trim();
  if (name.length < 2) throw new Error("Podaj nazwę premii, dodatku albo kary (min. 2 znaki).");
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Podaj poprawną kwotę, np. 50,00.");
  const kind = input.kind === "allowance" ? "allowance" : input.kind === "penalty" ? "penalty" : "bonus";
  const bonus: PayBonus = {
    id: newId("bon"),
    storeId: input.storeId,
    staffId: input.staffId,
    name: name.slice(0, 80),
    amount,
    kind,
    createdAt: now.toISOString(),
  };
  await backend.savePayBonus(bonus);
  return bonus;
}

/** Usuwa premię, dodatek albo karę (tylko właściciel). */
export async function deletePayBonusForOwner(
  actor: WorkActor,
  backend: Backend,
  bonusId: string,
): Promise<void> {
  assertCanEditPay(actor);
  await backend.deletePayBonus(bonusId);
}

export interface PayBonusesView {
  /** Pełna lista (opisy i kwoty) – tylko dla właściciela. */
  detailed: PayBonus[] | null;
  /** Sumy netto na osobę (premie + dodatki − kary); menedżer widzi tylko to. */
  totals: Record<string, number>;
}

/**
 * Widok premii, dodatków i kar zależny od roli (warstwa danych):
 * - właściciel: pełna lista i sumy,
 * - menedżer: tylko sumy dla widocznych osób (sprzedawcy i on sam), bez opisów i kwot pozycji,
 * - pozostali: nic.
 */
export async function loadPayBonusesView(
  actor: WorkActor,
  backend: Backend,
  storeId: string,
  staffList: Pick<Staff, "id" | "role">[],
): Promise<PayBonusesView> {
  if (actor.role !== "owner" && actor.role !== "manager") return { detailed: null, totals: {} };
  const all = await backend.listPayBonuses(storeId);
  const totals: Record<string, number> = {};
  for (const s of staffList) {
    if (!canViewPayRow(actor, s)) continue;
    if (!isPaidRole(s.role)) continue;
    const sum = all.filter((b) => b.staffId === s.id).reduce((acc, b) => acc + (b.kind === "penalty" ? -b.amount : b.amount), 0);
    totals[s.id] = sum;
  }
  return { detailed: actor.role === "owner" ? all : null, totals };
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

export { DEFAULT_WORK_SETTINGS, payForWork, roleRateFor, poolUsedMinutes };
export { PANEL_GATE_MESSAGES } from "./work";
