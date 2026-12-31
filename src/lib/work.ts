// Zmiana i praca: liczenie czasu pracy z przerwami i odcinkami, limity przerw, dzienny limit godzin,
// nadgodziny z tygodniową pulą, raport zmiany, płace (stawki ról, premie, dodatki, kary).
// Czyste funkcje – łatwe do testowania.
import { round2 } from "./money";
import type {
  Coupon,
  OvertimeGrant,
  OvertimeGrantStatus,
  PayBonus,
  Receipt,
  Refund,
  RolePayRates,
  Shift,
  ShiftReport,
  ShiftStaffReport,
  ShiftWorkEntry,
  ShiftReportStatus,
  Staff,
  WorkSettings,
} from "./types";

export const DEFAULT_WORK_SETTINGS: WorkSettings = {
  maxBreaksPerShift: 2,
  maxBreakMinutes: 30,
  splitWorkEnabled: false,
  dailyMaxMinutes: 480,
  overtimeMultiplierPercent: 150,
  weeklyOvertimePoolMinutes: 600,
  roleRates: { seller: 0, manager: 0 },
};

export const REPORT_REVIEW_DAYS = 3;
const MS_HOUR = 3_600_000;
const MS_DAY = 86_400_000;
const MS_MIN = 60_000;

function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeRoleRates(raw: unknown): RolePayRates {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rate = (v: unknown): number => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(100_000_000, n);
  };
  return { seller: rate(r.seller), manager: rate(r.manager) };
}

export function normalizeWorkSettings(raw: unknown): WorkSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    maxBreaksPerShift: int(r.maxBreaksPerShift, 0, 20, DEFAULT_WORK_SETTINGS.maxBreaksPerShift),
    maxBreakMinutes: int(r.maxBreakMinutes, 0, 720, DEFAULT_WORK_SETTINGS.maxBreakMinutes),
    splitWorkEnabled: Boolean(r.splitWorkEnabled),
    dailyMaxMinutes: int(r.dailyMaxMinutes, 0, 1440, DEFAULT_WORK_SETTINGS.dailyMaxMinutes),
    overtimeMultiplierPercent: int(r.overtimeMultiplierPercent, 100, 500, DEFAULT_WORK_SETTINGS.overtimeMultiplierPercent),
    weeklyOvertimePoolMinutes: int(r.weeklyOvertimePoolMinutes, 0, 10_000, DEFAULT_WORK_SETTINGS.weeklyOvertimePoolMinutes),
    roleRates: normalizeRoleRates(r.roleRates),
  };
}

/** Stawka godzinowa (grosze) dla roli pracownika. Właściciel nie ma płacy (0). */
export function roleRateFor(settings: Pick<WorkSettings, "roleRates">, role: Staff["role"]): number {
  if (role === "seller") return Math.max(0, Math.round(settings.roleRates.seller || 0));
  if (role === "manager") return Math.max(0, Math.round(settings.roleRates.manager || 0));
  return 0;
}

/** Czy rola jest płatna (właściciel nie ma płacy). */
export function isPaidRole(role: Staff["role"]): boolean {
  return role === "seller" || role === "manager";
}

/* ------------------------------ dni i tygodnie (czas lokalny) ------------------------------ */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Klucz dnia (YYYY-MM-DD) w czasie lokalnym. */
export function dayKeyOf(isoOrMs: string | number): string {
  const d = new Date(isoOrMs);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Początek dnia (czas lokalny) w ms. */
export function dayStartMs(day: string): number {
  const [y, m, d] = day.split("-").map((x) => Number(x));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return NaN;
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

/** Klucz dnia przesunięty o n dni. */
export function addDays(day: string, n: number): string {
  const s = dayStartMs(day);
  if (!Number.isFinite(s)) return day;
  const d = new Date(s);
  d.setDate(d.getDate() + n);
  return dayKeyOf(d.getTime());
}

/** Poniedziałek tygodnia, w którym jest podany dzień. */
export function weekStartDay(day: string): string {
  const s = dayStartMs(day);
  if (!Number.isFinite(s)) return day;
  const d = new Date(s);
  const dow = (d.getDay() + 6) % 7; // 0 = poniedziałek
  d.setDate(d.getDate() - dow);
  return dayKeyOf(d.getTime());
}

/* ------------------------------ czas pracy ------------------------------ */

function dur(start: string, end: string | null, nowMs: number): number {
  const s = Date.parse(start);
  if (!Number.isFinite(s)) return 0;
  const e = end ? Date.parse(end) : nowMs;
  if (!Number.isFinite(e)) return 0;
  return Math.max(0, e - s);
}

/** Rozbija przedział czasu [startMs, endMs) na dni lokalne i dodaje do mapy. */
function splitByDay(startMs: number, endMs: number, out: Record<string, number>): void {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return;
  let cur = startMs;
  let guard = 0;
  while (cur < endMs && guard < 400) {
    guard += 1;
    const day = dayKeyOf(cur);
    const nextDayStart = dayStartMs(addDays(day, 1));
    const end = Math.min(endMs, nextDayStart);
    out[day] = (out[day] ?? 0) + Math.max(0, end - cur);
    cur = end;
  }
}

export function isOnBreak(entry: ShiftWorkEntry | null | undefined): boolean {
  return Boolean(entry && entry.breaks.some((b) => !b.end));
}

export function hasOpenSegment(entry: ShiftWorkEntry | null | undefined): boolean {
  return Boolean(entry && entry.segments.some((s) => !s.end));
}

/** Czy pracownik teraz pracuje (ma otwarty odcinek i nie jest na przerwie). */
export function isWorking(entry: ShiftWorkEntry | null | undefined): boolean {
  return Boolean(entry && !entry.ended && hasOpenSegment(entry) && !isOnBreak(entry));
}

/** Łączny czas przerw (wliczając otwartą przerwę do teraz). */
export function entryBreakMs(entry: ShiftWorkEntry, nowMs: number = Date.now()): number {
  return entry.breaks.reduce((s, b) => s + dur(b.start, b.end, nowMs), 0);
}

/** Czas pracy = suma odcinków minus przerwy (nigdy mniej niż 0). */
export function entryWorkMs(entry: ShiftWorkEntry, nowMs: number = Date.now()): number {
  const seg = entry.segments.reduce((s, g) => s + dur(g.start, g.end, nowMs), 0);
  return Math.max(0, seg - entryBreakMs(entry, nowMs));
}

/** Czas pracy pracownika w podziale na dni lokalne (ms). */
export function entryWorkByDay(entry: ShiftWorkEntry, nowMs: number = Date.now()): Record<string, number> {
  const seg: Record<string, number> = {};
  const brk: Record<string, number> = {};
  for (const g of entry.segments) {
    const s = Date.parse(g.start);
    const e = g.end ? Date.parse(g.end) : nowMs;
    splitByDay(s, e, seg);
  }
  for (const b of entry.breaks) {
    const s = Date.parse(b.start);
    const e = b.end ? Date.parse(b.end) : nowMs;
    splitByDay(s, e, brk);
  }
  const out: Record<string, number> = {};
  for (const day of Object.keys(seg)) out[day] = Math.max(0, (seg[day] ?? 0) - (brk[day] ?? 0));
  for (const day of Object.keys(brk)) if (!(day in out)) out[day] = 0;
  return out;
}

/** Ile milisekund przerw jeszcze zostało (wg limitu minut). */
export function breakRemainingMs(entry: ShiftWorkEntry | null | undefined, settings: WorkSettings, nowMs: number = Date.now()): number {
  const limit = Math.max(0, settings.maxBreakMinutes) * MS_MIN;
  const used = entry ? entryBreakMs(entry, nowMs) : 0;
  return Math.max(0, limit - used);
}

/** Ilość przerw jeszcze dostępnych (wg limitu liczby przerw). */
export function breaksLeft(entry: ShiftWorkEntry | null | undefined, settings: WorkSettings): number {
  const used = entry ? entry.breaks.length : 0;
  return Math.max(0, settings.maxBreaksPerShift - used);
}

/** Czy można teraz zacząć przerwę. */
export function canTakeBreak(entry: ShiftWorkEntry | null | undefined, settings: WorkSettings, nowMs: number = Date.now()): boolean {
  if (!entry || entry.ended || isOnBreak(entry) || !hasOpenSegment(entry)) return false;
  if (entry.breaks.length >= settings.maxBreaksPerShift) return false;
  return breakRemainingMs(entry, settings, nowMs) > 0;
}

/** Powód zablokowania przycisku „Przerwa” (albo null, gdy można wziąć przerwę). */
export function breakBlockedReason(entry: ShiftWorkEntry | null | undefined, settings: WorkSettings, nowMs: number = Date.now()): string | null {
  if (!entry) return "Najpierw rozpocznij pracę.";
  if (entry.ended) return "Praca w tej zmianie jest zakończona.";
  if (isOnBreak(entry)) return null;
  if (!hasOpenSegment(entry)) return "Najpierw rozpocznij pracę.";
  if (entry.breaks.length >= settings.maxBreaksPerShift) {
    return `Wykorzystano limit przerw na tej zmianie (${settings.maxBreaksPerShift}).`;
  }
  if (breakRemainingMs(entry, settings, nowMs) <= 0) {
    return `Wykorzystano limit czasu przerw (${settings.maxBreakMinutes} min).`;
  }
  return null;
}

/** Czy można teraz rozpocząć pracę (albo wznowić w kolejnym odcinku). */
export function canStartWork(
  shift: Pick<Shift, "closedAt" | "work"> | null | undefined,
  staffId: string,
  settings: WorkSettings,
): { ok: boolean; reason?: string } {
  if (!shift || shift.closedAt) return { ok: false, reason: "Brak otwartej zmiany – menedżer musi najpierw otworzyć zmianę." };
  const entry = shift.work.find((w) => w.staffId === staffId);
  if (!entry) return { ok: true };
  if (!entry.ended) return { ok: false, reason: "Praca jest już rozpoczęta." };
  if (!settings.splitWorkEnabled) {
    return {
      ok: false,
      reason: "Praca w odcinkach jest wyłączona – w tej zmianie możesz pracować jednym odcinkiem (od Startu pracy do Końca pracy).",
    };
  }
  return { ok: true };
}

/** Sterowany zegar: zamyka otwarte przerwy i odcinki pracy o podanej godzinie (przy zamykaniu zmiany). */
export function autoCloseWorkAt(work: ShiftWorkEntry[], nowIso: string): ShiftWorkEntry[] {
  return work.map((e) => {
    const breaks = e.breaks.map((b) => (b.end ? b : { ...b, end: nowIso }));
    const segments = e.segments.map((s) => (s.end ? s : { ...s, end: nowIso }));
    const touched = breaks !== e.breaks || segments !== e.segments;
    const open = e.breaks.some((b) => !b.end) || e.segments.some((s) => !s.end);
    return { ...e, breaks, segments, ended: e.ended || open || touched, endedAt: e.endedAt ?? (open || touched ? nowIso : null) };
  });
}

/** Formatuje czas trwania: 7 godz. 30 min. */
export function fmtDuration(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} godz.` : `${h} godz. ${m} min`;
}

/** Formatuje godziny (np. 7,5 godz.). */
export function fmtHours(hours: number): string {
  return `${String(round2(hours)).replace(".", ",")} godz.`;
}

/* ------------------------------ dzienny limit i nadgodziny ------------------------------ */

const MS_OT_ACCEPT = 24 * 60 * 60 * 1000;

export const OVERTIME_STATUS_LABEL: Record<OvertimeGrantStatus, string> = {
  pending: "Oczekujące",
  accepted: "Zaakceptowane",
  auto_accepted: "Zaakceptowane automatycznie",
  rejected: "Odrzucone",
};

type GrantLike = Pick<OvertimeGrant, "staffId" | "day" | "minutes"> & {
  status?: OvertimeGrantStatus;
  createdAt?: string;
};

/**
 * Status zlecenia na teraz: oczekujące bez decyzji przez 24 h od zlecenia staje się
 * zaakceptowane automatycznie. Stare wpisy bez statusu są zaakceptowane.
 */
export function grantStatusNow(grant: GrantLike, nowMs: number = Date.now()): OvertimeGrantStatus {
  const status = grant.status ?? "accepted";
  if (status !== "pending") return status;
  const created = grant.createdAt ? Date.parse(grant.createdAt) : NaN;
  if (Number.isFinite(created) && nowMs >= created + MS_OT_ACCEPT) return "auto_accepted";
  return "pending";
}

/** Czy zlecenie obowiązuje (nadgodziny zlecone): zaakceptowane albo zaakceptowane automatycznie. */
export function grantIsActive(grant: GrantLike, nowMs: number = Date.now()): boolean {
  const s = grantStatusNow(grant, nowMs);
  return s === "accepted" || s === "auto_accepted";
}

/** Czy zlecenie rezerwuje pulę (oczekujące, zaakceptowane albo automatycznie zaakceptowane; odrzucone nie). */
export function grantReservesPool(grant: GrantLike, nowMs: number = Date.now()): boolean {
  return grantStatusNow(grant, nowMs) !== "rejected";
}

/** Suma zleconych (obowiązujących) nadgodzin (min) pracownika na dany dzień. */
export function overtimeGrantedMinutes(grants: GrantLike[], staffId: string, day: string, nowMs: number = Date.now()): number {
  return grants
    .filter((g) => g.staffId === staffId && g.day === day && grantIsActive(g, nowMs))
    .reduce((s, g) => s + Math.max(0, Math.round(g.minutes || 0)), 0);
}

/** Ile minut nadgodzin zlecono na dany dzień (alias czytelny w UI). */
export function grantedOvertimeMs(grants: GrantLike[], staffId: string, day: string, nowMs: number = Date.now()): number {
  return overtimeGrantedMinutes(grants, staffId, day, nowMs) * MS_MIN;
}

export interface PoolSummary {
  poolMinutes: number;
  /** Zlecone i obowiązujące (zaakceptowane) w tygodniu. */
  acceptedMinutes: number;
  /** Oczekujące na decyzję pracownika (rezerwują pulę). */
  pendingMinutes: number;
  /** Zajęta pula: zaakceptowane + oczekujące. */
  usedMinutes: number;
  remainingMinutes: number;
}

/** Wspólna pula nadgodzin w tygodniu podanego dnia (wszyscy pracownicy razem; tydzień od poniedziałku). */
export function poolSummary(grants: GrantLike[], day: string, settings: Pick<WorkSettings, "weeklyOvertimePoolMinutes">, nowMs: number = Date.now()): PoolSummary {
  const start = weekStartDay(day);
  const end = addDays(start, 7);
  let acceptedMinutes = 0;
  let pendingMinutes = 0;
  for (const g of grants) {
    if (g.day < start || g.day >= end) continue;
    const s = grantStatusNow(g, nowMs);
    if (s === "rejected") continue;
    const m = Math.max(0, Math.round(g.minutes || 0));
    if (s === "pending") pendingMinutes += m;
    else acceptedMinutes += m;
  }
  const poolMinutes = Math.max(0, Math.round(settings.weeklyOvertimePoolMinutes || 0));
  const usedMinutes = acceptedMinutes + pendingMinutes;
  return { poolMinutes, acceptedMinutes, pendingMinutes, usedMinutes, remainingMinutes: Math.max(0, poolMinutes - usedMinutes) };
}

/** Zajęta wspólna pula nadgodzin (min) w tygodniu, w którym jest podany dzień (zaakceptowane + oczekujące). */
export function poolUsedMinutes(grants: GrantLike[], _staffId: string | null, day: string, nowMs: number = Date.now()): number {
  const start = weekStartDay(day);
  const end = addDays(start, 7);
  return poolSummary(grants.filter((g) => g.day >= start && g.day < end), day, { weeklyOvertimePoolMinutes: Number.MAX_SAFE_INTEGER }, nowMs).usedMinutes;
}

/** Ile minut wspólnej puli nadgodzin zostało w tygodniu podanego dnia. */
export function poolRemainingMinutes(
  grants: GrantLike[],
  _staffId: string | null,
  day: string,
  settings: Pick<WorkSettings, "weeklyOvertimePoolMinutes">,
  nowMs: number = Date.now(),
): number {
  return poolSummary(grants, day, settings, nowMs).remainingMinutes;
}

/** Podział czasu pracy pracownika jednej zmiany na zwykły, nadgodziny i niepoliczony. */
export interface WorkBreakdown {
  workMs: number;
  regularMs: number;
  overtimeMs: number;
  skippedMs: number;
}

/**
 * Dzienny limit godzin liczy się na osobę i na dzień (czas lokalny). Czas ponad limit
 * to nadgodziny — ale tylko do wysokości nadgodzin zleconych na ten dzień.
 * Reszta ponad limit (bez zleconych nadgodzin) nie jest liczona do pracy i płacy.
 */
export function entryBreakdown(
  entry: ShiftWorkEntry,
  settings: Pick<WorkSettings, "dailyMaxMinutes">,
  grants: Pick<OvertimeGrant, "staffId" | "day" | "minutes">[],
  nowMs: number = Date.now(),
): WorkBreakdown {
  const byDay = entryWorkByDay(entry, nowMs);
  const limitMs = Math.max(0, settings.dailyMaxMinutes || 0) * MS_MIN;
  // Oczekujące nadgodziny jeszcze nie obowiązują – liczą się dopiero po akceptacji.
  let workMs = 0;
  let regularMs = 0;
  let overtimeMs = 0;
  let skippedMs = 0;
  for (const [day, w] of Object.entries(byDay)) {
    workMs += w;
    if (limitMs <= 0) {
      regularMs += w;
      continue;
    }
    const reg = Math.min(w, limitMs);
    const extra = w - reg;
    const granted = grantedOvertimeMs(grants, entry.staffId, day, nowMs);
    const ot = Math.min(extra, granted);
    regularMs += reg;
    overtimeMs += ot;
    skippedMs += extra - ot;
  }
  return { workMs, regularMs, overtimeMs, skippedMs };
}

/** Ile nadgodzin (ms) wykorzystano danego dnia (ponad dzienny limit, w ramach zleconych). */
export function overtimeUsedMsForDay(
  entry: ShiftWorkEntry,
  settings: Pick<WorkSettings, "dailyMaxMinutes">,
  grants: Pick<OvertimeGrant, "staffId" | "day" | "minutes">[],
  day: string,
  nowMs: number = Date.now(),
): number {
  const limitMs = Math.max(0, settings.dailyMaxMinutes || 0) * MS_MIN;
  if (limitMs <= 0) return 0;
  const w = entryWorkByDay(entry, nowMs)[day] ?? 0;
  const extra = Math.max(0, w - limitMs);
  return Math.min(extra, grantedOvertimeMs(grants, entry.staffId, day, nowMs));
}

export const WORK_GATE_MESSAGES = {
  noShift: "Brak otwartej zmiany – otwórz zmianę w zakładce „Zmiana”, żeby korzystać z kasy.",
  notStarted: "Rozpocznij pracę w zakładce „Zmiana”, żeby korzystać z kasy.",
  ended: "Zakończyłeś pracę na tej zmianie. Kasa jest zablokowana.",
  onBreak: "Jesteś na przerwie – kliknij „Wracam” w zakładce „Zmiana”, żeby korzystać z kasy.",
  dailyLimit: "Osiągnięto dzienny limit godzin pracy. Poproś menedżera o nadgodziny.",
  noAccess: "Brak uprawnień do korzystania z kasy.",
} as const;

/** Komunikaty blokady całego panelu dla menedżera, który teraz nie pracuje. */
export const PANEL_GATE_MESSAGES = {
  noShift: "Brak otwartej zmiany – poczekaj, aż właściciel otworzy zmianę.",
  notStarted: "Rozpocznij pracę, żeby korzystać z panelu.",
  ended: "Zakończyłeś pracę na tej zmianie – panel jest zablokowany do następnej zmiany.",
  onBreak: "Jesteś na przerwie – kliknij „Wracam”, żeby korzystać z panelu.",
  dailyLimit: "Osiągnięto dzienny limit godzin pracy – panel jest zablokowany.",
  noAccess: "Brak uprawnień do korzystania z panelu.",
} as const;

export interface WorkGate {
  ok: boolean;
  reason?: string;
  /** Limit dzienny osiągnięty (praca zatrzymana, chyba że są zlecone nadgodziny). */
  dailyLimitReached?: boolean;
}

/**
 * Brama kasy: kto może teraz korzystać z kasy.
 * - właściciel: bez startu pracy i bez płacy (wystarczy otwarta zmiana),
 * - menedżer i sprzedawca: otwarta zmiana + rozpoczęta praca + nie na przerwie + dzienny limit z nadgodzinami.
 */
export function workGate(
  shift: Pick<Shift, "closedAt" | "work"> | null | undefined,
  actor: Pick<Staff, "id" | "role"> | null | undefined,
  settings: Pick<WorkSettings, "dailyMaxMinutes">,
  grants: Pick<OvertimeGrant, "staffId" | "day" | "minutes">[],
  nowMs: number = Date.now(),
): WorkGate {
  if (!actor) return { ok: false, reason: WORK_GATE_MESSAGES.noAccess };
  if (actor.role === "viewer") return { ok: false, reason: WORK_GATE_MESSAGES.noAccess };
  if (!shift || shift.closedAt) return { ok: false, reason: WORK_GATE_MESSAGES.noShift };
  if (actor.role === "owner") return { ok: true };
  const entry = shift.work.find((w) => w.staffId === actor.id) ?? null;
  if (!entry || entry.segments.length === 0) return { ok: false, reason: WORK_GATE_MESSAGES.notStarted };
  if (entry.ended) return { ok: false, reason: WORK_GATE_MESSAGES.ended };
  if (!hasOpenSegment(entry)) return { ok: false, reason: WORK_GATE_MESSAGES.notStarted };
  if (isOnBreak(entry)) return { ok: false, reason: WORK_GATE_MESSAGES.onBreak };
  const limitMs = Math.max(0, settings.dailyMaxMinutes || 0) * MS_MIN;
  if (limitMs > 0) {
    const today = dayKeyOf(nowMs);
    const todayWork = entryWorkByDay(entry, nowMs)[today] ?? 0;
    if (todayWork >= limitMs) {
      const extra = todayWork - limitMs;
      const granted = grantedOvertimeMs(grants, actor.id, today, nowMs);
      const overtimeLeft = granted - Math.min(extra, granted);
      if (overtimeLeft <= 0) {
        return { ok: false, reason: WORK_GATE_MESSAGES.dailyLimit, dailyLimitReached: true };
      }
    }
  }
  return { ok: true };
}

/* ------------------------------ raport zmiany ------------------------------ */

/** Buduje raport zmiany na podstawie pracy pracowników, paragonów, zwrotów i kuponów z okresu zmiany. */
export function computeShiftReport(input: {
  shift: Pick<Shift, "openedAt" | "work">;
  closedAt: string;
  receipts: Pick<Receipt, "createdAt" | "total" | "payment" | "discountTotal">[];
  refunds: Pick<Refund, "createdAt" | "amount">[];
  coupons: Pick<Coupon, "status" | "usedAt">[];
  settings?: Pick<WorkSettings, "dailyMaxMinutes">;
  grants?: Pick<OvertimeGrant, "staffId" | "day" | "minutes">[];
}): ShiftReport {
  const from = Date.parse(input.shift.openedAt);
  const to = Date.parse(input.closedAt);
  const inRange = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= from && t <= to;
  };
  const settings = input.settings ?? DEFAULT_WORK_SETTINGS;
  const grants = input.grants ?? [];

  const receipts = input.receipts.filter((r) => inRange(r.createdAt));
  const refunds = input.refunds.filter((r) => inRange(r.createdAt));
  const couponsUsed = input.coupons.filter((c) => c.status === "used" && inRange(c.usedAt)).length;

  // Właściciel nie ma płacy – nie trafia do raportu godzin.
  const staff: ShiftStaffReport[] = input.shift.work
    .filter((e) => e.segments.length > 0 && e.role !== "owner")
    .map((e) => {
      const b = entryBreakdown(e, settings, grants, to);
      const breakMs = entryBreakMs(e, to);
      const regularHours = round2(b.regularMs / MS_HOUR);
      const overtimeHours = round2(b.overtimeMs / MS_HOUR);
      const skippedHours = round2(b.skippedMs / MS_HOUR);
      return {
        staffId: e.staffId,
        staffName: e.staffName,
        role: e.role,
        workMs: b.workMs,
        breakMs,
        breaks: e.breaks.length,
        hours: round2(regularHours + overtimeHours),
        regularHours,
        overtimeHours,
        skippedHours,
      };
    })
    .sort((a, b) => b.workMs - a.workMs || a.staffName.localeCompare(b.staffName, "pl"));

  const totalWorkMs = staff.reduce((s, r) => s + r.workMs, 0);
  const totalBreakMs = staff.reduce((s, r) => s + r.breakMs, 0);
  const totalHours = round2(staff.reduce((s, r) => s + r.hours, 0));

  const salesTotal = receipts.reduce((s, r) => s + Math.max(0, r.total), 0);
  const salesCash = receipts.filter((r) => r.payment === "cash").reduce((s, r) => s + Math.max(0, r.total), 0);
  const salesCard = receipts.filter((r) => r.payment !== "cash").reduce((s, r) => s + Math.max(0, r.total), 0);
  const discountsTotal = receipts.reduce((s, r) => s + Math.max(0, r.discountTotal), 0);
  const refundsTotal = refunds.reduce((s, r) => s + Math.max(0, r.amount), 0);

  return {
    staff,
    totalHours,
    totalWorkMs,
    totalBreakMs,
    receiptsCount: receipts.length,
    salesTotal,
    salesCash,
    salesCard,
    refundsCount: refunds.length,
    refundsTotal,
    discountsTotal,
    couponsUsed,
    note: "",
    status: "draft",
    submittedAt: null,
    reviewedAt: null,
    reviewedBy: null,
    rejectReason: null,
    dueAt: null,
  };
}

export function reportDueAt(submittedAtIso: string): string {
  return new Date(Date.parse(submittedAtIso) + REPORT_REVIEW_DAYS * MS_DAY).toISOString();
}

export type ReportDisplayStatus = "draft" | "submitted" | "overdue" | "approved" | "rejected";

/** Stan raportu do wyświetlenia („overdue” = oddany, po 3 dniach, dalej czeka na decyzję). */
export function reportDisplayStatus(report: Pick<ShiftReport, "status" | "dueAt"> | null | undefined, nowMs: number = Date.now()): ReportDisplayStatus {
  if (!report) return "draft";
  if (report.status === "submitted") {
    const due = report.dueAt ? Date.parse(report.dueAt) : NaN;
    if (Number.isFinite(due) && nowMs > due) return "overdue";
    return "submitted";
  }
  return report.status;
}

export const REPORT_STATUS_LABEL: Record<ReportDisplayStatus, string> = {
  draft: "Szkic – do oddania",
  submitted: "Oddany – czeka na decyzję",
  overdue: "Po terminie – czeka na decyzję",
  approved: "Zatwierdzony",
  rejected: "Odrzucony – do poprawy",
};

export function reportStatusLabel(report: Pick<ShiftReport, "status" | "dueAt"> | null | undefined, nowMs: number = Date.now()): string {
  return REPORT_STATUS_LABEL[reportDisplayStatus(report, nowMs)];
}

/* ------------------------------ płace ------------------------------ */

export interface PayCalc {
  base: number;
  bonuses: number;
  total: number;
}

/** Wyliczenie wypłaty: godziny × stawka + premie i dodatki − kary (wszystko w groszach). */
export function payForHours(hours: number, hourlyRate: number, bonusesTotal: number = 0): PayCalc {
  const h = Math.max(0, Number(hours) || 0);
  const rate = Math.max(0, Math.round(Number(hourlyRate) || 0));
  const bonuses = Math.round(Number(bonusesTotal) || 0);
  const base = Math.round(h * rate);
  return { base, bonuses, total: Math.max(0, base + bonuses) };
}

export interface ShiftPayCalc {
  regularPay: number;
  overtimePay: number;
  bonuses: number;
  total: number;
}

/**
 * Wyliczenie wypłaty za pracę: godziny zwykłe × stawka roli + nadgodziny × stawka × mnożnik
 * + premie, dodatki i kary (netto, w groszach).
 */
export function payForWork(input: {
  regularHours: number;
  overtimeHours: number;
  hourlyRate: number;
  multiplierPercent: number;
  bonusesNet?: number;
}): ShiftPayCalc {
  const regular = Math.max(0, Number(input.regularHours) || 0);
  const overtime = Math.max(0, Number(input.overtimeHours) || 0);
  const rate = Math.max(0, Math.round(Number(input.hourlyRate) || 0));
  const mult = Math.max(100, Math.round(Number(input.multiplierPercent) || 100));
  const bonuses = Math.round(Number(input.bonusesNet) || 0);
  const regularPay = Math.round(regular * rate);
  const overtimePay = Math.round((overtime * rate * mult) / 100);
  const total = Math.max(0, regularPay + overtimePay + bonuses);
  return { regularPay, overtimePay, bonuses, total };
}

/** Granice miesiąca w czasie lokalnym (od początku miesiąca do początku następnego). */
export function periodBounds(year: number, month: number): { fromIso: string; toIso: string } {
  const from = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const to = new Date(year, month, 1, 0, 0, 0, 0);
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

export type PayPeriodKind = "all" | "currentMonth" | "prevMonth" | "week" | "day" | "range";

export const PAY_PERIOD_LABEL: Record<PayPeriodKind, string> = {
  all: "Od początku",
  currentMonth: "Bieżący miesiąc",
  prevMonth: "Poprzedni miesiąc",
  week: "Tydzień",
  day: "Dzień",
  range: "Zakres dat",
};

/** Granice okresu rozliczenia wypłat (czas lokalny). Zakres dat „od–do” włącznie. */
export function payPeriodBounds(
  kind: PayPeriodKind,
  now: Date = new Date(),
  range?: { from?: string; to?: string },
): { fromIso: string; toIso: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (kind === "all") {
    return { fromIso: new Date(1970, 0, 1, 0, 0, 0, 0).toISOString(), toIso: new Date(2100, 0, 1, 0, 0, 0, 0).toISOString() };
  }
  if (kind === "currentMonth") return periodBounds(y, m + 1);
  if (kind === "prevMonth") return m === 0 ? periodBounds(y - 1, 12) : periodBounds(y, m);
  if (kind === "week") {
    const d = new Date(y, m, now.getDate(), 0, 0, 0, 0);
    const dow = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dow);
    const end = new Date(d);
    end.setDate(end.getDate() + 7);
    return { fromIso: d.toISOString(), toIso: end.toISOString() };
  }
  if (kind === "day") {
    const d = new Date(y, m, now.getDate(), 0, 0, 0, 0);
    const end = new Date(y, m, now.getDate() + 1, 0, 0, 0, 0);
    return { fromIso: d.toISOString(), toIso: end.toISOString() };
  }
  // zakres dat (YYYY-MM-DD, czas lokalny, włącznie)
  const fromDay = range?.from && /^\d{4}-\d{2}-\d{2}$/.test(range.from) ? range.from : dayKeyOf(now.getTime());
  const toDay = range?.to && /^\d{4}-\d{2}-\d{2}$/.test(range.to) ? range.to : fromDay;
  const fromMs = dayStartMs(fromDay);
  const toMs = dayStartMs(addDays(toDay, 1));
  const a = Math.min(fromMs, toMs - 1);
  const b = Math.max(fromMs, toMs - 1);
  const start = new Date(a);
  start.setHours(0, 0, 0, 0);
  const endDay = dayKeyOf(b);
  const end = new Date(dayStartMs(addDays(endDay, 1)));
  return { fromIso: start.toISOString(), toIso: end.toISOString() };
}

export interface PeriodPayBreakdown {
  shifts: number;
  regularHours: number;
  overtimeHours: number;
  hours: number;
  regularPay: number;
  overtimePay: number;
  base: number;
  bonuses: number;
  total: number;
}

/**
 * Rozliczenie pracownika za okres: bierze raporty oddane i zatwierdzone („submitted”/„approved”)
 * ze zmian zamkniętych w okresie. Godziny pochodzą z raportów (także po korekcie menedżera).
 * Stawka zależy od roli; nadgodziny są płatne stawką × mnożnik; premie/dodatki/kary to kwota netto.
 */
export function calcPeriodPay(input: {
  staffId: string;
  hourlyRate: number;
  overtimeMultiplierPercent?: number;
  bonusesNet?: number;
  /** Starsza nazwa pola (dodatnie premie) – używana, gdy nie ma bonusesNet. */
  bonusesTotal?: number;
  shifts: Pick<Shift, "closedAt" | "report">[];
  fromIso: string;
  toIso: string;
}): PeriodPayBreakdown {
  const from = Date.parse(input.fromIso);
  const to = Date.parse(input.toIso);
  let regularHours = 0;
  let overtimeHours = 0;
  let shifts = 0;
  for (const s of input.shifts) {
    if (!s.closedAt || !s.report) continue;
    if (s.report.status !== "submitted" && s.report.status !== "approved") continue;
    const t = Date.parse(s.closedAt);
    if (!Number.isFinite(t) || t < from || t >= to) continue;
    const row = s.report.staff.find((r) => r.staffId === input.staffId);
    if (!row) continue;
    const total = Math.max(0, Number(row.hours) || 0);
    const ot = Math.max(0, Math.min(total, Number(row.overtimeHours ?? 0) || 0));
    const reg = row.regularHours !== undefined && row.regularHours !== null ? Math.max(0, Math.min(total, Number(row.regularHours) || 0)) : Math.max(0, total - ot);
    regularHours += reg;
    overtimeHours += ot;
    shifts += 1;
  }
  regularHours = round2(regularHours);
  overtimeHours = round2(overtimeHours);
  const hours = round2(regularHours + overtimeHours);
  const bonusesNet = Math.round(Number(input.bonusesNet ?? input.bonusesTotal ?? 0) || 0);
  const pay = payForWork({
    regularHours,
    overtimeHours,
    hourlyRate: input.hourlyRate,
    multiplierPercent: input.overtimeMultiplierPercent ?? 150,
    bonusesNet,
  });
  return {
    shifts,
    regularHours,
    overtimeHours,
    hours,
    regularPay: pay.regularPay,
    overtimePay: pay.overtimePay,
    base: pay.regularPay + pay.overtimePay,
    bonuses: pay.bonuses,
    total: pay.total,
  };
}

/** Suma premii, dodatków i kar netto pracownika (kary odejmowane; grosze). */
export function bonusesTotalFor(bonuses: Pick<PayBonus, "staffId" | "amount" | "kind">[], staffId: string): number {
  return bonuses
    .filter((b) => b.staffId === staffId)
    .reduce((s, b) => {
      const amount = Math.max(0, Math.round(b.amount));
      return s + (b.kind === "penalty" ? -amount : amount);
    }, 0);
}

/** Etykieta roli pracownika w raporcie (skrót). */
export function roleLabel(role: Staff["role"]): string {
  if (role === "owner") return "Właściciel";
  if (role === "manager") return "Menedżer";
  if (role === "seller") return "Sprzedawca";
  return "Podgląd";
}

export const BONUS_KIND_LABEL: Record<PayBonus["kind"], string> = {
  bonus: "Premia",
  allowance: "Dodatek",
  penalty: "Kara",
};

/** Polska nazwa miesiąca (1-12). */
export const MONTH_NAMES = [
  "styczeń",
  "luty",
  "marzec",
  "kwiecień",
  "maj",
  "czerwiec",
  "lipiec",
  "sierpień",
  "wrzesień",
  "październik",
  "listopad",
  "grudzień",
];
