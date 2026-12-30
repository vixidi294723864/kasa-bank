// Zmiana i praca: liczenie czasu pracy z przerwami i odcinkami, limity przerw, raport zmiany, płace.
// Czyste funkcje – łatwe do testowania.
import { round2 } from "./money";
import type {
  Coupon,
  PayBonus,
  Receipt,
  Refund,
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
};

export const REPORT_REVIEW_DAYS = 3;
const MS_HOUR = 3_600_000;
const MS_DAY = 86_400_000;

function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeWorkSettings(raw: unknown): WorkSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    maxBreaksPerShift: int(r.maxBreaksPerShift, 0, 20, DEFAULT_WORK_SETTINGS.maxBreaksPerShift),
    maxBreakMinutes: int(r.maxBreakMinutes, 0, 720, DEFAULT_WORK_SETTINGS.maxBreakMinutes),
    splitWorkEnabled: Boolean(r.splitWorkEnabled),
  };
}

/* ------------------------------ czas pracy ------------------------------ */

function dur(start: string, end: string | null, nowMs: number): number {
  const s = Date.parse(start);
  if (!Number.isFinite(s)) return 0;
  const e = end ? Date.parse(end) : nowMs;
  if (!Number.isFinite(e)) return 0;
  return Math.max(0, e - s);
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

/** Ile milisekund przerw jeszcze zostało (wg limitu minut). */
export function breakRemainingMs(entry: ShiftWorkEntry | null | undefined, settings: WorkSettings, nowMs: number = Date.now()): number {
  const limit = Math.max(0, settings.maxBreakMinutes) * 60_000;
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

/* ------------------------------ raport zmiany ------------------------------ */

/** Buduje raport zmiany na podstawie pracy pracowników, paragonów, zwrotów i kuponów z okresu zmiany. */
export function computeShiftReport(input: {
  shift: Pick<Shift, "openedAt" | "work">;
  closedAt: string;
  receipts: Pick<Receipt, "createdAt" | "total" | "payment" | "discountTotal">[];
  refunds: Pick<Refund, "createdAt" | "amount">[];
  coupons: Pick<Coupon, "status" | "usedAt">[];
}): ShiftReport {
  const from = Date.parse(input.shift.openedAt);
  const to = Date.parse(input.closedAt);
  const inRange = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= from && t <= to;
  };

  const receipts = input.receipts.filter((r) => inRange(r.createdAt));
  const refunds = input.refunds.filter((r) => inRange(r.createdAt));
  const couponsUsed = input.coupons.filter((c) => c.status === "used" && inRange(c.usedAt)).length;

  const staff: ShiftStaffReport[] = input.shift.work
    .filter((e) => e.segments.length > 0)
    .map((e) => {
      const workMs = entryWorkMs(e, to);
      const breakMs = entryBreakMs(e, to);
      return {
        staffId: e.staffId,
        staffName: e.staffName,
        role: e.role,
        workMs,
        breakMs,
        breaks: e.breaks.length,
        hours: round2(workMs / MS_HOUR),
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

/** Wyliczenie wypłaty: godziny × stawka + premie i dodatki (wszystko w groszach). */
export function payForHours(hours: number, hourlyRate: number, bonusesTotal: number = 0): PayCalc {
  const h = Math.max(0, Number(hours) || 0);
  const rate = Math.max(0, Math.round(Number(hourlyRate) || 0));
  const bonuses = Math.max(0, Math.round(Number(bonusesTotal) || 0));
  const base = Math.round(h * rate);
  return { base, bonuses, total: base + bonuses };
}

/** Granice miesiąca w czasie lokalnym (od początku miesiąca do początku następnego). */
export function periodBounds(year: number, month: number): { fromIso: string; toIso: string } {
  const from = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const to = new Date(year, month, 1, 0, 0, 0, 0);
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

/**
 * Rozliczenie pracownika za okres: bierze raporty oddane i zatwierdzone („submitted”/„approved”)
 * ze zmian zamkniętych w okresie. Godziny pochodzą z raportów (także po korekcie menedżera).
 */
export function calcPeriodPay(input: {
  staffId: string;
  hourlyRate: number;
  bonusesTotal: number;
  shifts: Pick<Shift, "closedAt" | "report">[];
  fromIso: string;
  toIso: string;
}): { hours: number; shifts: number; base: number; bonuses: number; total: number } {
  const from = Date.parse(input.fromIso);
  const to = Date.parse(input.toIso);
  let hours = 0;
  let shifts = 0;
  for (const s of input.shifts) {
    if (!s.closedAt || !s.report) continue;
    if (s.report.status !== "submitted" && s.report.status !== "approved") continue;
    const t = Date.parse(s.closedAt);
    if (!Number.isFinite(t) || t < from || t >= to) continue;
    const row = s.report.staff.find((r) => r.staffId === input.staffId);
    if (!row) continue;
    hours += Math.max(0, Number(row.hours) || 0);
    shifts += 1;
  }
  hours = round2(hours);
  const pay = payForHours(hours, input.hourlyRate, input.bonusesTotal);
  return { hours, shifts, base: pay.base, bonuses: pay.bonuses, total: pay.total };
}

export function bonusesTotalFor(bonuses: Pick<PayBonus, "staffId" | "amount">[], staffId: string): number {
  return bonuses.filter((b) => b.staffId === staffId).reduce((s, b) => s + Math.max(0, Math.round(b.amount)), 0);
}

/** Etykieta roli pracownika w raporcie (skrót). */
export function roleLabel(role: Staff["role"]): string {
  if (role === "owner") return "Właściciel";
  if (role === "manager") return "Menedżer";
  if (role === "seller") return "Sprzedawca";
  return "Podgląd";
}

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
