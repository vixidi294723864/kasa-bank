"use client";

// Zakładka „Zmiana”: otwieranie/zamykanie zmiany, start/koniec pracy, przerwy, raport zmiany,
// oddawanie raportu przez menedżera i zatwierdzanie/odrzucanie przez właściciela.
import {
  AlarmClock,
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  Coffee,
  Lock,
  LogIn,
  Play,
  Square,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Spinner, cx } from "@/components/ui";
import { fmtDateTime, fmtPln, fmtTime } from "@/lib/money";
import {
  canEditPay,
  canManageShift,
  canOperateWork,
  canReviewShiftReport,
  canViewPayRow,
  canViewReports,
} from "@/lib/permissions";
import {
  breakBlockedReason,
  breakRemainingMs,
  breaksLeft,
  canStartWork,
  canTakeBreak,
  entryBreakMs,
  entryWorkMs,
  bonusesTotalFor,
  fmtDuration,
  fmtHours,
  isOnBreak,
  isWorking,
  payForHours,
  reportDisplayStatus,
  reportStatusLabel,
  roleLabel,
  type ReportDisplayStatus,
} from "@/lib/work";
import {
  closeShiftFor,
  endBreakFor,
  endWorkFor,
  loadWorkSettings,
  openShiftFor,
  reviewReportFor,
  startBreakFor,
  startWorkFor,
  submitReportFor,
} from "@/lib/work-actions";
import type { PayBonus, PayRate, Shift, ShiftReport, ShiftStaffReport, WorkSettings } from "@/lib/types";
import type { PosCtx } from "../ctx";

const STATUS_COLOR: Record<ReportDisplayStatus, "slate" | "blue" | "amber" | "emerald" | "rose"> = {
  draft: "slate",
  submitted: "blue",
  overdue: "amber",
  approved: "emerald",
  rejected: "rose",
};

function StatusBadge({ report, nowMs }: { report: ShiftReport | null; nowMs: number }) {
  const status = reportDisplayStatus(report, nowMs);
  return <Badge color={STATUS_COLOR[status]}>{reportStatusLabel(report, nowMs)}</Badge>;
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-extrabold text-slate-900">{value}</div>
      {sub ? <div className="text-xs font-medium text-slate-500">{sub}</div> : null}
    </div>
  );
}

function parseHoursText(text: string): number {
  const s = String(text ?? "").trim().replace(",", ".");
  if (s === "") return NaN;
  return Number(s);
}

/* ------------------------------ raport zmiany (karta) ------------------------------ */

function ReportCard({
  pos,
  shift,
  payRates,
  payBonuses,
  nowMs,
  onChanged,
}: {
  pos: PosCtx;
  shift: Shift;
  payRates: PayRate[];
  payBonuses: PayBonus[];
  nowMs: number;
  onChanged: () => Promise<void>;
}) {
  const { backend, store, staff, toast } = pos;
  const report = shift.report;
  const editable = canManageShift(staff) && Boolean(report) && (report!.status === "draft" || report!.status === "rejected");
  const canReview = canReviewShiftReport(staff);
  const [hoursText, setHoursText] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  // Po zmianie stanu raportu (oddanie / odrzucenie) wczytaj godziny i notatkę z raportu.
  useEffect(() => {
    if (!report) return;
    const next: Record<string, string> = {};
    for (const row of report.staff) next[row.staffId] = String(row.hours).replace(".", ",");
    setHoursText(next);
    setNote(report.note ?? "");
  }, [report?.status, report?.submittedAt, report?.reviewedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!report) return null;

  const status = reportDisplayStatus(report, nowMs);
  const hourValue = (row: ShiftStaffReport): number => {
    if (!editable) return row.hours;
    const n = parseHoursText(hoursText[row.staffId] ?? "");
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const hoursValid = report.staff.every((row) => {
    if (!editable) return true;
    const n = parseHoursText(hoursText[row.staffId] ?? "");
    return Number.isFinite(n) && n >= 0 && n <= 48;
  });
  const previewTotal = report.staff.reduce((s, row) => s + hourValue(row), 0);

  async function runAction(fn: () => Promise<void>, okMsg: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      await onChanged();
      toast(okMsg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wykonać operacji.");
    } finally {
      setBusy(false);
    }
  }

  const submit = () =>
    runAction(async () => {
      const hours: Record<string, number> = {};
      for (const row of report.staff) hours[row.staffId] = parseHoursText(hoursText[row.staffId] ?? "");
      await submitReportFor(staff, backend, shift, { hours, note });
    }, report.status === "rejected" ? "Raport poprawiony i oddany ponownie." : "Raport oddany właścicielowi.");

  const approve = () => runAction(async () => void (await reviewReportFor(staff, backend, shift, "approved")), "Raport zatwierdzony.");
  const reject = () =>
    runAction(async () => {
      await reviewReportFor(staff, backend, shift, "rejected", rejectReason);
      setRejecting(false);
      setRejectReason("");
    }, "Raport odrzucony – wrócił do menedżera.");

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-base font-extrabold text-slate-900">
            <CalendarClock className="h-4 w-4 text-slate-400" />
            {fmtDateTime(shift.openedAt)} – {shift.closedAt ? fmtDateTime(shift.closedAt) : "trwa"}
            <StatusBadge report={report} nowMs={nowMs} />
          </div>
          <div className="mt-1 text-xs font-medium text-slate-500">
            Otworzył: {shift.openedByName}
            {shift.closedByName ? ` · Zamknął: ${shift.closedByName}` : ""}
            {report.submittedAt ? ` · Oddany: ${fmtDateTime(report.submittedAt)}` : ""}
            {report.dueAt && status !== "approved" && status !== "rejected" ? ` · Termin: ${fmtDateTime(report.dueAt)}` : ""}
          </div>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {status === "overdue" ? (
          <Alert tone="warn">
            <span className="inline-flex items-center gap-1.5">
              <AlarmClock className="h-4 w-4" /> Raport jest po terminie (minęły 3 dni od oddania) – nadal czeka na decyzję właściciela.
            </span>
          </Alert>
        ) : null}
        {report.status === "approved" ? (
          <Alert tone="success">
            Zatwierdzony przez {report.reviewedBy ?? "właściciela"}
            {report.reviewedAt ? ` dnia ${fmtDateTime(report.reviewedAt)}` : ""}.
          </Alert>
        ) : null}
        {report.status === "rejected" ? (
          <Alert tone="error">
            Odrzucony przez {report.reviewedBy ?? "właściciela"}
            {report.reviewedAt ? ` dnia ${fmtDateTime(report.reviewedAt)}` : ""}. Powód: {report.rejectReason || "—"}
            {editable ? " Popraw raport i oddaj go ponownie." : ""}
          </Alert>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}

        {/* Pracownicy */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Pracownik</th>
                <th className="px-4 py-2.5">Godziny pracy</th>
                <th className="px-4 py-2.5">Przerwy</th>
                <th className="px-4 py-2.5 text-right">Wypłata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.staff.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">
                    Nikt nie pracował w tej zmianie.
                  </td>
                </tr>
              ) : (
                report.staff.map((row) => {
                  const visible = canViewPayRow(staff, { id: row.staffId, role: row.role });
                  const rate = payRates.find((r) => r.staffId === row.staffId)?.hourlyRate ?? 0;
                  const bonuses = bonusesTotalFor(payBonuses, row.staffId);
                  const pay = payForHours(hourValue(row), rate, bonuses);
                  return (
                    <tr key={row.staffId} className="align-middle">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{row.staffName}</div>
                        <div className="text-xs font-medium text-slate-500">{roleLabel(row.role)}</div>
                      </td>
                      <td className="px-4 py-3">
                        {editable ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={hoursText[row.staffId] ?? ""}
                              onChange={(e) => setHoursText((h) => ({ ...h, [row.staffId]: e.target.value }))}
                              className="h-10 w-20 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-sm font-bold text-slate-900 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                              aria-label={`Godziny: ${row.staffName}`}
                            />
                            <span className="text-xs font-semibold text-slate-500">godz.</span>
                          </div>
                        ) : (
                          <span className="font-bold text-slate-900">{fmtHours(row.hours)}</span>
                        )}
                        <div className="text-xs font-medium text-slate-500">wg zegara: {fmtDuration(row.workMs)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{fmtDuration(row.breakMs)}</div>
                        <div className="text-xs font-medium text-slate-500">{row.breaks} przerw</div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {visible ? (
                          <>
                            <div className="font-extrabold text-slate-900">{fmtPln(pay.total)}</div>
                            <div className="text-xs font-medium text-slate-500">
                              {fmtPln(rate)}/h · premie {fmtPln(pay.bonuses)}
                            </div>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400">
                            <Lock className="h-3.5 w-3.5" /> Płace kierowników widzi tylko właściciel
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Podsumowanie */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <StatTile label="Pracownicy" value={String(report.staff.length)} />
          <StatTile label="Suma godzin" value={fmtHours(previewTotal)} sub={editable ? "na podstawie wpisanych godzin" : undefined} />
          <StatTile label="Paragony" value={String(report.receiptsCount)} />
          <StatTile label="Zarobek" value={fmtPln(report.salesTotal)} sub={`gotówka ${fmtPln(report.salesCash)} · karta ${fmtPln(report.salesCard)}`} />
          <StatTile label="Rabaty" value={fmtPln(report.discountsTotal)} />
          <StatTile label="Zwroty" value={String(report.refundsCount)} sub={fmtPln(report.refundsTotal)} />
        </div>
        <div className="text-xs font-medium text-slate-500">
          Kupony użyte w zmianie: <span className="font-bold text-slate-800">{report.couponsUsed}</span>
        </div>

        {/* Notatka */}
        <div>
          <div className="mb-1.5 text-sm font-semibold text-slate-700">Notatka do raportu</div>
          {editable ? (
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="Np. krótka informacja o zmianie, brakach towaru, sytuacjach przy kasie…"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
            />
          ) : (
            <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{report.note || "Brak notatki."}</div>
          )}
        </div>

        {/* Przyciski */}
        {editable ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-slate-500">
              Możesz poprawić godziny pracy i dodać notatkę. Po oddaniu raport trafi do właściciela (ma 3 dni na decyzję).
            </div>
            <Btn onClick={submit} disabled={busy || !hoursValid}>
              {busy ? <Spinner className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              {report.status === "rejected" ? "Popraw i oddaj ponownie" : "Oddaj raport"}
            </Btn>
          </div>
        ) : null}

        {report.status === "submitted" && canReview ? (
          <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
            {!rejecting ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-semibold text-slate-700">Twoja decyzja jako właściciela:</div>
                <div className="flex gap-2">
                  <Btn onClick={approve} disabled={busy}>
                    {busy ? <Spinner className="h-4 w-4" /> : <Check className="h-4 w-4" />} Zatwierdź
                  </Btn>
                  <Btn variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
                    <X className="h-4 w-4" /> Odrzuć
                  </Btn>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="text-sm font-semibold text-slate-700">Powód odrzucenia (zobaczy go menedżer):</div>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="Np. godziny pracy Kasi się nie zgadzają – popraw wg grafiku."
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/15"
                />
                <div className="flex flex-wrap gap-2">
                  <Btn variant="danger" onClick={reject} disabled={busy || rejectReason.trim().length < 2}>
                    {busy ? <Spinner className="h-4 w-4" /> : <X className="h-4 w-4" />} Potwierdź odrzucenie
                  </Btn>
                  <Btn
                    variant="secondary"
                    onClick={() => {
                      setRejecting(false);
                      setRejectReason("");
                    }}
                    disabled={busy}
                  >
                    Anuluj
                  </Btn>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {report.status === "draft" && !editable ? (
          <Alert tone="info">Szkic raportu – menedżer musi go oddać przyciskiem „Oddaj raport”.</Alert>
        ) : null}
        {report.status === "submitted" && !canReview ? (
          <Alert tone="info">Raport czeka na decyzję właściciela (ma na nią 3 dni od oddania).</Alert>
        ) : null}
      </div>
    </Card>
  );
}

/* ------------------------------ panel ------------------------------ */

export function ZmianaPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, toast } = pos;
  const canOperate = canOperateWork(staff);
  const canManage = canManageShift(staff);
  const canSeeReports = canViewReports(staff);

  const [shifts, setShifts] = useState<Shift[]>([]);
  const [workSettings, setWorkSettings] = useState<WorkSettings | null>(null);
  const [payRates, setPayRates] = useState<PayRate[]>([]);
  const [payBonuses, setPayBonuses] = useState<PayBonus[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const [s, ws, rates, bonuses] = await Promise.all([
        backend.listShifts(store.id),
        loadWorkSettings(backend, store.id),
        backend.listPayRates(store.id),
        backend.listPayBonuses(store.id),
      ]);
      setShifts([...s].sort((a, b) => b.openedAt.localeCompare(a.openedAt)));
      setWorkSettings(ws);
      setPayRates(rates);
      setPayBonuses(bonuses);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Nie udało się wczytać danych zmiany.");
    } finally {
      setLoaded(true);
    }
  }, [backend, store.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function run(fn: () => Promise<void>, okMsg: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
      setNowMs(Date.now());
      toast(okMsg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wykonać operacji.");
    } finally {
      setBusy(false);
    }
  }

  const openShift = useMemo(() => shifts.find((s) => !s.closedAt) ?? null, [shifts]);
  const closedShifts = useMemo(() => shifts.filter((s) => s.closedAt), [shifts]);
  const myEntry = openShift?.work.find((w) => w.staffId === staff.id) ?? null;
  const myRate = payRates.find((r) => r.staffId === staff.id)?.hourlyRate ?? 0;
  const myBonuses = bonusesTotalFor(payBonuses, staff.id);

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Spinner /> Wczytuję zmianę…
      </div>
    );
  }
  if (loadError) return <Alert tone="error">{loadError}</Alert>;

  const settings = workSettings ?? { maxBreaksPerShift: 2, maxBreakMinutes: 30, splitWorkEnabled: false };
  const onBreak = isOnBreak(myEntry);
  const working = isWorking(myEntry);
  const myWorkMs = myEntry ? entryWorkMs(myEntry, nowMs) : 0;
  const myBreakMs = myEntry ? entryBreakMs(myEntry, nowMs) : 0;
  const startCheck = canStartWork(openShift, staff.id, settings);
  const breakReason = breakBlockedReason(myEntry, settings, nowMs);
  const canBreak = canTakeBreak(myEntry, settings, nowMs);
  const openSegments = myEntry ? myEntry.segments.filter((s) => !s.end).length : 0;

  const myStatusLabel = !canOperate
    ? "Podgląd – brak pracy na zmianie"
    : onBreak
      ? `Przerwa od ${fmtTime(myEntry!.breaks[myEntry!.breaks.length - 1].start)}`
      : working
        ? `Pracujesz${openShift ? ` (odcinek ${myEntry!.segments.length})` : ""} od ${fmtTime(myEntry!.segments[myEntry!.segments.length - 1].start)}`
        : myEntry?.ended
          ? "Praca w tej zmianie zakończona"
          : "Nie rozpoczęto pracy";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Zmiana i praca</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Otwieranie i zamykanie zmiany, start i koniec pracy, przerwy oraz raport zmiany.
          </p>
        </div>
        <div className="text-xs font-semibold text-slate-500">
          Zmiana: {fmtDateTime(new Date(nowMs).toISOString())}
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {/* Zmiana */}
      <Card className="p-5">
        {!openShift ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900">Brak otwartej zmiany</div>
                <div className="text-sm text-slate-500">
                  {canManage
                    ? "Otwórz zmianę, żeby kasa mogła działać i pracownicy mogli rozpocząć pracę. W tym samym czasie może być otwarta tylko jedna zmiana."
                    : "Menedżer musi najpierw otworzyć zmianę. Wtedy możesz rozpocząć pracę."}
                </div>
              </div>
            </div>
            {canManage ? (
              <Btn onClick={() => run(async () => void (await openShiftFor(staff, backend, store.id)), "Zmiana otwarta.")} disabled={busy}>
                {busy ? <Spinner className="h-4 w-4" /> : <LogIn className="h-4 w-4" />} Otwórz zmianę
              </Btn>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-base font-extrabold text-slate-900">
                    Zmiana otwarta <Badge color="emerald">Trwa</Badge>
                  </div>
                  <div className="text-sm text-slate-500">
                    Otwarta {fmtDateTime(openShift.openedAt)} przez <span className="font-semibold text-slate-700">{openShift.openedByName}</span>
                    {" "}· czas trwania: <span className="font-semibold text-slate-700">{fmtDuration(nowMs - Date.parse(openShift.openedAt))}</span>
                  </div>
                </div>
              </div>
              {canManage ? (
                !confirmClose ? (
                  <Btn variant="dark" onClick={() => setConfirmClose(true)} disabled={busy}>
                    <Square className="h-4 w-4" /> Zamknij zmianę
                  </Btn>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">Zamknąć zmianę i policzyć raport?</span>
                    <Btn
                      variant="danger"
                      onClick={() =>
                        run(async () => {
                          await closeShiftFor(staff, backend, store.id);
                          setConfirmClose(false);
                        }, "Zmiana zamknięta. Raport czeka na oddanie.")
                      }
                      disabled={busy}
                    >
                      {busy ? <Spinner className="h-4 w-4" /> : <Square className="h-4 w-4" />} Tak, zamknij
                    </Btn>
                    <Btn variant="secondary" onClick={() => setConfirmClose(false)} disabled={busy}>
                      Anuluj
                    </Btn>
                  </div>
                )
              ) : null}
            </div>
            {confirmClose ? (
              <Alert tone="warn">
                Przy zamknięciu zmiany praca wszystkich obecnych osób zostanie automatycznie zakończona, a z paragonów, zwrotów i kuponów
                z czasu zmiany powstanie raport. Potem oddasz go właścicielowi.
              </Alert>
            ) : null}
            {canManage && openShift.work.length > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-slate-200/80">
                <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Kto pracuje na zmianie
                </div>
                <ul className="divide-y divide-slate-100">
                  {openShift.work.map((w) => {
                    const onB = isOnBreak(w);
                    const workNow = isWorking(w);
                    return (
                      <li key={w.staffId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{w.staffName}</span>
                          <span className="text-xs font-medium text-slate-500">{roleLabel(w.role)}</span>
                          <Badge color={onB ? "amber" : workNow ? "emerald" : "slate"}>
                            {onB ? "Na przerwie" : workNow ? "Pracuje" : "Zakończył pracę"}
                          </Badge>
                        </div>
                        <div className="text-xs font-semibold text-slate-600">
                          Czas pracy: <span className="text-slate-900">{fmtDuration(entryWorkMs(w, nowMs))}</span> · przerwy:{" "}
                          {fmtDuration(entryBreakMs(w, nowMs))} ({w.breaks.length} z {settings.maxBreaksPerShift})
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </Card>

      {/* Moja praca */}
      {canOperate ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-base font-extrabold text-slate-900">Moja praca</div>
                <Badge color={onBreak ? "amber" : working ? "emerald" : "slate"}>{myStatusLabel}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
                <span>
                  Czas pracy: <span className="font-extrabold text-slate-900">{fmtDuration(myWorkMs)}</span>
                </span>
                <span>
                  Przerwy:{" "}
                  <span className="font-extrabold text-slate-900">
                    {myEntry ? myEntry.breaks.length : 0} z {settings.maxBreaksPerShift}
                  </span>{" "}
                  · zostało <span className="font-bold text-slate-800">{fmtDuration(myBreakMs)}</span> z {settings.maxBreakMinutes} min
                </span>
                {onBreak ? (
                  <span className="font-semibold text-amber-700">
                    Trwa przerwa · zostało {fmtDuration(breakRemainingMs(myEntry, settings, nowMs))}
                  </span>
                ) : null}
              </div>
              {(myEntry?.segments.length ?? 0) > 0 ? (
                <div className="mt-1 text-xs font-medium text-slate-500">
                  Odcinki pracy: {myEntry!.segments.length} (zakończone: {myEntry!.segments.filter((s) => s.end).length}
                  {openSegments ? ", jeden trwa" : ""}) · tryb odcinków: {settings.splitWorkEnabled ? "włączony" : "wyłączony"}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!openShift ? null : onBreak ? (
                <Btn
                  onClick={() => run(async () => void (await endBreakFor(staff, backend, store.id)), "Wróciłeś z przerwy.")}
                  disabled={busy}
                >
                  {busy ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4" />} Wracam
                </Btn>
              ) : working ? (
                <>
                  <Btn
                    variant="amber"
                    onClick={() => run(async () => void (await startBreakFor(staff, backend, store.id)), "Przerwa rozpoczęta.")}
                    disabled={busy || !canBreak}
                    title={breakReason ?? "Rozpocznij przerwę"}
                  >
                    <Coffee className="h-4 w-4" /> Przerwa
                  </Btn>
                  <Btn
                    variant="danger"
                    onClick={() => run(async () => void (await endWorkFor(staff, backend, store.id)), "Koniec pracy zapisany.")}
                    disabled={busy}
                  >
                    <Square className="h-4 w-4" /> Koniec pracy
                  </Btn>
                </>
              ) : (
                <Btn
                  onClick={() => run(async () => void (await startWorkFor(staff, backend, store.id)), "Start pracy zapisany.")}
                  disabled={busy || !startCheck.ok}
                  title={startCheck.reason ?? "Rozpocznij pracę"}
                >
                  {busy ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4" />} Start pracy
                </Btn>
              )}
            </div>
          </div>

          {openShift && !working && !onBreak ? (
            <div className="mt-3 text-xs font-medium text-slate-500">
              {startCheck.ok
                ? settings.splitWorkEnabled
                  ? "Możesz pracować w kilku odcinkach w ciągu tej zmiany – każdy odcinek sumuje się do czasu pracy."
                  : "Praca w odcinkach jest wyłączona: w tej zmianie liczysz się jako jeden odcinek od Startu do Końca pracy."
                : startCheck.reason}
            </div>
          ) : null}
          {working && !canBreak && breakReason ? (
            <div className="mt-3 text-xs font-semibold text-amber-700">{breakReason}</div>
          ) : null}
          {working && canBreak && myEntry ? (
            <div className="mt-3 text-xs font-medium text-slate-500">
              Możesz wziąć jeszcze {breaksLeft(myEntry, settings)} przerw (łącznie do {settings.maxBreakMinutes} min). Czas przerwy nie liczy się do pracy.
            </div>
          ) : null}
          {!openShift ? (
            <div className="mt-3 text-xs font-medium text-slate-500">Start pracy będzie możliwy, gdy menedżer otworzy zmianę.</div>
          ) : null}
        </Card>
      ) : null}

      {/* Sprzedawca: tylko swoje zmiany i swoja wypłata */}
      {!canSeeReports ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-4">
            <div className="text-base font-extrabold text-slate-900">Moje zmiany i wypłata</div>
            <div className="text-xs font-medium text-slate-500">Widzisz tylko siebie. Stawki i premie ustala właściciel.</div>
          </div>
          <div className="divide-y divide-slate-100">
            {closedShifts.filter((s) => s.work.some((w) => w.staffId === staff.id && w.segments.length > 0)).length === 0 ? (
              <EmptyState icon={<ClipboardList className="h-10 w-10" />} title="Brak zakończonych zmian" text="Po zamknięciu zmiany zobaczysz tu swoje godziny i wyliczenie wypłaty." />
            ) : (
              closedShifts
                .filter((s) => s.work.some((w) => w.staffId === staff.id && w.segments.length > 0))
                .map((s) => {
                  const row = s.report?.staff.find((r) => r.staffId === staff.id);
                  const hours = row ? row.hours : 0;
                  const pay = payForHours(hours, myRate, myBonuses);
                  const counted = s.report && (s.report.status === "submitted" || s.report.status === "approved");
                  return (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{fmtDateTime(s.openedAt)} – {s.closedAt ? fmtDateTime(s.closedAt) : ""}</div>
                        <div className="text-xs font-medium text-slate-500">
                          Czas pracy: {row ? fmtHours(row.hours) : "—"} · przerwy: {row ? `${fmtDuration(row.breakMs)} (${row.breaks})` : "—"}
                          {s.report ? ` · raport: ${reportStatusLabel(s.report, nowMs).toLowerCase()}` : ""}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-extrabold text-slate-900">{fmtPln(pay.total)}</div>
                        <div className="text-xs font-medium text-slate-500">
                          {fmtHours(hours)} × {fmtPln(myRate)}/h + premie {fmtPln(myBonuses)}
                          {counted ? "" : " · nie liczy się do wypłaty (raport nieoddany)"}
                        </div>
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </Card>
      ) : (
        <>
          {/* Raporty zmiany */}
          <div className="flex flex-wrap items-end justify-between gap-2 pt-1">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Raporty zmiany</h2>
              <p className="text-xs font-medium text-slate-500">
                {canReviewShiftReport(staff)
                  ? "Masz 3 dni na sprawdzenie każdego oddanego raportu. Odrzucony raport wraca do menedżera do poprawy."
                  : "Raporty oddajesz właścicielowi przyciskiem „Oddaj raport”. Możesz poprawić godziny i dodać notatkę."}
              </p>
            </div>
          </div>
          {closedShifts.length === 0 ? (
            <Card>
              <EmptyState icon={<ClipboardList className="h-10 w-10" />} title="Brak zamkniętych zmian" text="Po zamknięciu zmiany pojawi się tu raport z godzinami, paragonami, zarobkiem i zwrotami." />
            </Card>
          ) : (
            <div className="space-y-4">
              {closedShifts.map((s) => (
                <ReportCard key={s.id} pos={pos} shift={s} payRates={payRates} payBonuses={payBonuses} nowMs={nowMs} onChanged={load} />
              ))}
            </div>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs font-medium text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Coffee className="h-3.5 w-3.5" /> Limity przerw: {settings.maxBreaksPerShift} na zmianę, łącznie {settings.maxBreakMinutes} min
        </span>
        <span>Praca w odcinkach: {settings.splitWorkEnabled ? "włączona" : "wyłączona"}</span>
        {canEditPay(staff) ? (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <Undo2 className="h-3.5 w-3.5" /> Limity, stawki i premie ustawisz w zakładce „Płace”.
          </span>
        ) : (
          <span>Limity przerw, stawki i premie ustala właściciel w zakładce „Płace”.</span>
        )}
      </div>
    </div>
  );
}
