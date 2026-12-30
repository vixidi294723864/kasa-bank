import { describe, expect, it } from "vitest";
import { tabsForRole } from "@/components/pos/ctx";
import type { Backend } from "@/lib/backend";
import {
  canEditPay,
  canManageShift,
  canOperateWork,
  canOpenPlace,
  canReviewShiftReport,
  canViewPayRow,
  canViewReports,
  WORK_MANAGE_MESSAGE,
  WORK_OPERATE_MESSAGE,
  WORK_REVIEW_MESSAGE,
  PAY_EDIT_MESSAGE,
} from "@/lib/permissions";
import {
  autoCloseWorkAt,
  breakBlockedReason,
  breakRemainingMs,
  breaksLeft,
  calcPeriodPay,
  canStartWork,
  canTakeBreak,
  computeShiftReport,
  DEFAULT_WORK_SETTINGS,
  entryBreakMs,
  entryWorkMs,
  isOnBreak,
  isWorking,
  normalizeWorkSettings,
  payForHours,
  periodBounds,
  reportDisplayStatus,
  reportDueAt,
  REPORT_REVIEW_DAYS,
  bonusesTotalFor,
} from "@/lib/work";
import {
  addPayBonusForOwner,
  closeShiftFor,
  deletePayBonusForOwner,
  endBreakFor,
  endWorkFor,
  loadWorkSettings,
  openShiftFor,
  reviewReportFor,
  saveWorkSettingsForOwner,
  setPayRateForOwner,
  startBreakFor,
  startWorkFor,
  submitReportFor,
  WORK_SETTINGS_KEY,
  type WorkActor,
} from "@/lib/work-actions";
import type { Coupon, PayBonus, PayRate, Receipt, Refund, Shift, ShiftWorkEntry, Staff } from "@/lib/types";

const STORE = "s1";
const OWNER: WorkActor = { id: "u_owner", name: "Anna Kowalska", role: "owner" };
const MANAGER: WorkActor = { id: "u_manager", name: "Marek Nowak", role: "manager" };
const MANAGER2: WorkActor = { id: "u_manager2", name: "Ola Wyrwij", role: "manager" };
const SELLER: WorkActor = { id: "u_seller", name: "Kasia Wiśniewska", role: "seller" };
const SELLER2: WorkActor = { id: "u_seller2", name: "Basia Nowak", role: "seller" };
const VIEWER: WorkActor = { id: "u_viewer", name: "Piotr Zieliński", role: "viewer" };
const ALL_STAFF: Staff[] = [OWNER, MANAGER, MANAGER2, SELLER, SELLER2, VIEWER].map((a) => ({
  ...a,
  storeId: STORE,
  pinHash: "",
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
}));

const at = (h: number, m = 0, day = 30) => new Date(2026, 11, day, h, m, 0, 0); // grudzień 2026 (czas lokalny)
const iso = (d: Date) => d.toISOString();

function entry(over: Partial<ShiftWorkEntry> = {}): ShiftWorkEntry {
  return { staffId: SELLER.id, staffName: SELLER.name, role: "seller", segments: [], breaks: [], ended: false, ...over };
}

/** Magazyn w pamięci dla akcji zmiany i płac. */
function fakeBackend(seed: { receipts?: Receipt[]; refunds?: Refund[]; coupons?: Coupon[]; settings?: Record<string, unknown> } = {}) {
  const settings = new Map<string, unknown>(Object.entries(seed.settings ?? {}).map(([k, v]) => [`${STORE}:${k}`, v]));
  const shifts = new Map<string, Shift>();
  const payRates = new Map<string, PayRate>();
  const payBonuses = new Map<string, PayBonus>();
  const receipts = seed.receipts ?? [];
  const refunds = seed.refunds ?? [];
  const coupons = seed.coupons ?? [];
  const backend = {
    async getSetting(storeId: string, key: string) {
      return settings.get(`${storeId}:${key}`) ?? null;
    },
    async saveSetting(storeId: string, key: string, value: unknown) {
      settings.set(`${storeId}:${key}`, value);
    },
    async listShifts(storeId: string) {
      return [...shifts.values()].filter((s) => s.storeId === storeId);
    },
    async saveShift(s: Shift) {
      shifts.set(s.id, s);
    },
    async listPayRates(storeId: string) {
      return [...payRates.values()].filter((r) => r.storeId === storeId);
    },
    async savePayRate(r: PayRate) {
      payRates.set(r.id, r);
    },
    async listPayBonuses(storeId: string) {
      return [...payBonuses.values()].filter((b) => b.storeId === storeId);
    },
    async savePayBonus(b: PayBonus) {
      payBonuses.set(b.id, b);
    },
    async deletePayBonus(id: string) {
      payBonuses.delete(id);
    },
    async listReceipts() {
      return receipts;
    },
    async listRefunds() {
      return refunds;
    },
    async listCoupons() {
      return coupons;
    },
  } as unknown as Backend;
  return { backend, settings, shifts, payRates, payBonuses };
}

function receipt(over: Partial<Receipt> = {}): Receipt {
  return {
    id: "r1",
    storeId: STORE,
    number: "0001",
    createdAt: iso(at(9)),
    items: [],
    subtotal: 2000,
    discountTotal: 200,
    total: 1800,
    vatTotal: 0,
    payment: "cash",
    cashGiven: 2000,
    change: 200,
    ...over,
  } as Receipt;
}

/* ------------------------------ liczenie czasu ------------------------------ */

describe("liczenie czasu pracy z przerwami i odcinkami", () => {
  it("czas pracy = suma odcinków minus przerwy, a przerwa otwarta liczy się do teraz", () => {
    const e = entry({
      segments: [
        { start: iso(at(8)), end: iso(at(12)) }, // 4 h
        { start: iso(at(12, 30)), end: iso(at(16)) }, // 3,5 h
      ],
      breaks: [{ start: iso(at(10)), end: iso(at(10, 15)) }], // 15 min
      ended: true,
    });
    expect(entryWorkMs(e, at(16).getTime())).toBe((4 * 60 - 15 + 210) * 60_000);
    expect(entryBreakMs(e, at(16).getTime())).toBe(15 * 60_000);
    expect(entryWorkMs(e, at(16).getTime()) / 3_600_000).toBeCloseTo(7.25, 5);

    // otwarty odcinek i otwarta przerwa – liczone do „teraz”
    const live = entry({ segments: [{ start: iso(at(8)), end: null }], breaks: [{ start: iso(at(9)), end: null }] });
    expect(isWorking(live)).toBe(false); // na przerwie
    expect(isOnBreak(live)).toBe(true);
    expect(entryBreakMs(live, at(9, 20).getTime())).toBe(20 * 60_000);
    expect(entryWorkMs(live, at(9, 20).getTime())).toBe(60 * 60_000); // 8:00–9:20 = 80 min, minus 20 min przerwy
  });

  it("autoCloseWorkAt zamyka otwarte przerwy i odcinki o podanej godzinie", () => {
    const work = autoCloseWorkAt(
      [
        entry({ segments: [{ start: iso(at(8)), end: null }], breaks: [{ start: iso(at(11)), end: null }] }),
        entry({ staffId: MANAGER.id, staffName: MANAGER.name, role: "manager", segments: [{ start: iso(at(9)), end: iso(at(10)) }], ended: true, endedAt: iso(at(10)) }),
      ],
      iso(at(12)),
    );
    expect(work[0].ended).toBe(true);
    expect(work[0].segments[0].end).toBe(iso(at(12)));
    expect(work[0].breaks[0].end).toBe(iso(at(12)));
    expect(entryWorkMs(work[0], at(12).getTime())).toBe(3 * 3_600_000); // 8–12 = 4 h, przerwa 11–12 = 1 h
    expect(work[1].segments[0].end).toBe(iso(at(10))); // zamknięty odcinek bez zmian
    expect(work[1].endedAt).toBe(iso(at(10)));
  });

  it("praca w odcinkach: bez zgody właściciela tylko jeden odcinek, z zgodą kilka odcinków się sumuje", () => {
    const one: Shift = { closedAt: null, work: [] } as unknown as Shift;
    expect(canStartWork(one, SELLER.id, { ...DEFAULT_WORK_SETTINGS, splitWorkEnabled: false }).ok).toBe(true);

    const afterEnd = autoCloseWorkAt([entry({ segments: [{ start: iso(at(8)), end: null }] })], iso(at(12)));
    const shift = { closedAt: null, work: afterEnd } as unknown as Shift;
    const blocked = canStartWork(shift, SELLER.id, { ...DEFAULT_WORK_SETTINGS, splitWorkEnabled: false });
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toMatch(/odcinkach jest wyłączona/);
    expect(canStartWork(shift, SELLER.id, { ...DEFAULT_WORK_SETTINGS, splitWorkEnabled: true }).ok).toBe(true);
    expect(canStartWork(shift, MANAGER.id, DEFAULT_WORK_SETTINGS).ok).toBe(true); // inny pracownik może zacząć
    expect(canStartWork({ closedAt: iso(at(12)), work: [] } as unknown as Shift, SELLER.id, DEFAULT_WORK_SETTINGS).ok).toBe(false);
  });
});

/* ------------------------------ limity przerw ------------------------------ */

describe("limity przerw", () => {
  const settings = { maxBreaksPerShift: 2, maxBreakMinutes: 30, splitWorkEnabled: false };
  const workingEntry = () => entry({ segments: [{ start: iso(at(8)), end: null }] });

  it("pozwala na 2 przerwy i 30 minut łącznie; pokazuje ile zostało", () => {
    const e = workingEntry();
    expect(breaksLeft(e, settings)).toBe(2);
    expect(breakRemainingMs(e, settings, at(9).getTime())).toBe(30 * 60_000);
    expect(canTakeBreak(e, settings, at(9).getTime())).toBe(true);

    e.breaks.push({ start: iso(at(9)), end: iso(at(9, 10)) }); // 10 min
    expect(breaksLeft(e, settings)).toBe(1);
    expect(breakRemainingMs(e, settings, at(9, 30).getTime())).toBe(20 * 60_000);
    expect(canTakeBreak(e, settings, at(9, 30).getTime())).toBe(true);

    // otwarta przerwa zjada limit na bieżąco
    e.breaks.push({ start: iso(at(10)), end: null });
    expect(canTakeBreak(e, settings, at(10, 5).getTime())).toBe(false); // na przerwie
    expect(breakRemainingMs(e, settings, at(10, 25).getTime())).toBe(0);
    expect(canTakeBreak(e, settings, at(10, 25).getTime())).toBe(false);
    expect(breakBlockedReason(e, settings, at(10, 25).getTime())).toBeNull(); // powód „na przerwie” obsługuje UI
  });

  it("po wykorzystaniu liczby przerw przycisk jest zablokowany z powodem", () => {
    const e = workingEntry();
    e.breaks.push({ start: iso(at(9)), end: iso(at(9, 5)) });
    e.breaks.push({ start: iso(at(10)), end: iso(at(10, 5)) });
    expect(breaksLeft(e, settings)).toBe(0);
    expect(breakRemainingMs(e, settings, at(11).getTime())).toBe(20 * 60_000);
    expect(canTakeBreak(e, settings, at(11).getTime())).toBe(false);
    expect(breakBlockedReason(e, settings, at(11).getTime())).toMatch(/limit przerw na tej zmianie \(2\)/);
  });

  it("po wykorzystaniu limitu minut przycisk jest zablokowany z powodem", () => {
    const manyBreaks = { maxBreaksPerShift: 5, maxBreakMinutes: 30, splitWorkEnabled: false };
    const e = workingEntry();
    e.breaks.push({ start: iso(at(9)), end: iso(at(9, 20)) });
    e.breaks.push({ start: iso(at(10)), end: iso(at(10, 10)) });
    expect(breaksLeft(e, manyBreaks)).toBe(3);
    expect(breakRemainingMs(e, manyBreaks, at(11).getTime())).toBe(0);
    expect(canTakeBreak(e, manyBreaks, at(11).getTime())).toBe(false);
    expect(breakBlockedReason(e, manyBreaks, at(11).getTime())).toMatch(/limit czasu przerw \(30 min\)/);
  });

  it("bez rozpoczętej pracy nie można wziąć przerwy; limity 0 blokują przerwy", () => {
    expect(breakBlockedReason(null, settings, at(9).getTime())).toMatch(/Najpierw rozpocznij pracę/);
    expect(breakBlockedReason(entry(), settings, at(9).getTime())).toMatch(/Najpierw rozpocznij pracę/);
    const noBreaks = { maxBreaksPerShift: 0, maxBreakMinutes: 30, splitWorkEnabled: false };
    expect(canTakeBreak(workingEntry(), noBreaks, at(9).getTime())).toBe(false);
    const noMinutes = { maxBreaksPerShift: 2, maxBreakMinutes: 0, splitWorkEnabled: false };
    expect(canTakeBreak(workingEntry(), noMinutes, at(9).getTime())).toBe(false);
  });

  it("normalizeWorkSettings pilnuje domyślnych i zakresów", () => {
    expect(normalizeWorkSettings(null)).toEqual(DEFAULT_WORK_SETTINGS);
    expect(normalizeWorkSettings({ maxBreaksPerShift: 99, maxBreakMinutes: -5, splitWorkEnabled: 1 })).toEqual({
      maxBreaksPerShift: 20,
      maxBreakMinutes: 0,
      splitWorkEnabled: true,
    });
  });
});

/* ------------------------------ akcje zmiany ------------------------------ */

describe("zmiana: otwieranie, praca, przerwy, zamykanie i sumowanie", () => {
  it("tylko jedna otwarta zmiana; praca i przerwy zapisują czasy, po zamknięciu raport sumuje godziny i sprzedaż", async () => {
    const { backend } = fakeBackend({
      receipts: [
        receipt({ id: "r1", createdAt: iso(at(9)), payment: "cash", total: 1800, discountTotal: 200 }),
        receipt({ id: "r2", createdAt: iso(at(10, 30)), payment: "card", total: 5000, discountTotal: 500 }),
        receipt({ id: "r3", createdAt: iso(at(16, 30)), payment: "card", total: 9999, discountTotal: 0 }), // poza zmianą
        receipt({ id: "r0", createdAt: iso(at(7)), payment: "cash", total: 777, discountTotal: 0 }), // przed zmianą
      ],
      refunds: [
        { id: "rf1", createdAt: iso(at(11)), amount: 600 } as unknown as Refund,
        { id: "rf2", createdAt: iso(at(17)), amount: 100 } as unknown as Refund, // poza zmianą
      ],
      coupons: [
        { id: "k1", status: "used", usedAt: iso(at(9, 30)) } as unknown as Coupon,
        { id: "k2", status: "used", usedAt: iso(at(12)) } as unknown as Coupon,
        { id: "k3", status: "active", usedAt: null } as unknown as Coupon,
        { id: "k4", status: "used", usedAt: iso(at(18)) } as unknown as Coupon, // poza zmianą
      ],
    });

    // sprzedawca nie otworzy zmiany, podgląd nie otworzy tym bardziej
    await expect(openShiftFor(SELLER, backend, STORE, at(8))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    const shift = await openShiftFor(MANAGER, backend, STORE, at(8));
    expect(shift.openedByName).toBe(MANAGER.name);
    expect(shift.closedAt).toBeNull();
    await expect(openShiftFor(OWNER, backend, STORE, at(8, 5))).rejects.toThrow(/już otwarta/);

    // przed otwarciem… a tu już otwarta: sprzedawca start pracy 8:00
    let cur = await startWorkFor(SELLER, backend, STORE, at(8));
    await expect(startWorkFor(SELLER, backend, STORE, at(8, 5))).rejects.toThrow(/już rozpoczęta/);
    // przerwa 10:00–10:15
    cur = await startBreakFor(SELLER, backend, STORE, at(10));
    expect(isOnBreak(cur.work.find((w) => w.staffId === SELLER.id))).toBe(true);
    await expect(startBreakFor(SELLER, backend, STORE, at(10, 5))).rejects.toThrow(/już na przerwie/);
    cur = await endBreakFor(SELLER, backend, STORE, at(10, 15));
    expect(isOnBreak(cur.work.find((w) => w.staffId === SELLER.id))).toBe(false);
    // menedżer też pracuje: 9:00–13:00
    cur = await startWorkFor(MANAGER, backend, STORE, at(9));
    cur = await endWorkFor(MANAGER, backend, STORE, at(13));
    // sprzedawca kończy 16:00
    cur = await endWorkFor(SELLER, backend, STORE, at(16));

    const sellerEntry = cur.work.find((w) => w.staffId === SELLER.id)!;
    expect(sellerEntry.ended).toBe(true);
    expect(entryWorkMs(sellerEntry, at(16).getTime())).toBe((8 * 60 - 15) * 60_000); // 8 h bez 15 min przerwy
    expect(entryBreakMs(sellerEntry, at(16).getTime())).toBe(15 * 60_000);

    // zamykanie zmiany tylko menedżer/właściciel
    await expect(closeShiftFor(SELLER, backend, STORE, at(16))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    const closed = await closeShiftFor(MANAGER, backend, STORE, at(16));
    expect(closed.closedAt).toBe(iso(at(16)));
    expect(closed.closedByName).toBe(MANAGER.name);
    const report = closed.report!;
    expect(report.status).toBe("draft");
    expect(report.staff).toHaveLength(2);
    const sRow = report.staff.find((r) => r.staffId === SELLER.id)!;
    const mRow = report.staff.find((r) => r.staffId === MANAGER.id)!;
    expect(sRow.hours).toBe(7.75);
    expect(sRow.breakMs).toBe(15 * 60_000);
    expect(sRow.breaks).toBe(1);
    expect(mRow.hours).toBe(4);
    expect(report.totalHours).toBe(11.75);
    expect(report.totalWorkMs).toBe((7.75 + 4) * 3_600_000);
    expect(report.receiptsCount).toBe(2);
    expect(report.salesTotal).toBe(6800);
    expect(report.salesCash).toBe(1800);
    expect(report.salesCard).toBe(5000);
    expect(report.discountsTotal).toBe(700);
    expect(report.refundsCount).toBe(1);
    expect(report.refundsTotal).toBe(600);
    expect(report.couponsUsed).toBe(2);

    // po zamknięciu nie można otworzyć drugiej „startem pracy”
    await expect(startWorkFor(SELLER, backend, STORE, at(16, 5))).rejects.toThrow(/Brak otwartej zmiany/);
  });

  it("zamknięcie zmiany automatycznie kończy pracę obecnych i zamyka otwarte przerwy", async () => {
    const { backend } = fakeBackend();
    await openShiftFor(OWNER, backend, STORE, at(8));
    await startWorkFor(SELLER, backend, STORE, at(8));
    await startBreakFor(SELLER, backend, STORE, at(10));
    const closed = await closeShiftFor(OWNER, backend, STORE, at(10, 30));
    const e = closed.work[0];
    expect(e.ended).toBe(true);
    expect(e.segments[0].end).toBe(iso(at(10, 30)));
    expect(e.breaks[0].end).toBe(iso(at(10, 30)));
    expect(closed.report!.staff[0].hours).toBe(2); // 8:00–10:30 = 2,5 h minus 0,5 h przerwy
    expect(closed.report!.staff[0].breaks).toBe(1);
    expect(closed.report!.totalHours).toBe(2);
  });

  it("praca w odcinkach: kilka odcinków w zmianie sumuje się w raporcie", async () => {
    const { backend, settings } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { maxBreaksPerShift: 2, maxBreakMinutes: 30, splitWorkEnabled: true } } });
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await startWorkFor(SELLER, backend, STORE, at(8));
    await endWorkFor(SELLER, backend, STORE, at(10)); // odcinek 2 h
    await startWorkFor(SELLER, backend, STORE, at(11));
    await endWorkFor(SELLER, backend, STORE, at(14)); // odcinek 3 h
    let closed = await closeShiftFor(MANAGER, backend, STORE, at(14));
    expect(closed.report!.staff[0].hours).toBe(5);
    expect(closed.work[0].segments).toHaveLength(2);
    expect(await loadWorkSettings(backend, STORE)).toMatchObject({ splitWorkEnabled: true });
    expect(settings.get(`${STORE}:${WORK_SETTINGS_KEY}`)).toBeTruthy();

    // bez pracy w odcinkach drugi start jest zablokowany
    const fb2 = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { maxBreaksPerShift: 2, maxBreakMinutes: 30, splitWorkEnabled: false } } });
    await openShiftFor(MANAGER, fb2.backend, STORE, at(8));
    await startWorkFor(SELLER, fb2.backend, STORE, at(8));
    await endWorkFor(SELLER, fb2.backend, STORE, at(10));
    await expect(startWorkFor(SELLER, fb2.backend, STORE, at(11))).rejects.toThrow(/odcinkach jest wyłączona/);
    closed = await closeShiftFor(MANAGER, fb2.backend, STORE, at(14));
    expect(closed.report!.staff[0].hours).toBe(2);
  });

  it("limity przerw działają też w akcjach (blokada po limicie)", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { maxBreaksPerShift: 1, maxBreakMinutes: 15, splitWorkEnabled: false } } });
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await startWorkFor(SELLER, backend, STORE, at(8));
    // przerwa dłuższa niż limit (20 min przy limicie 15) – po powrocie limit minut wyczerpany
    await startBreakFor(SELLER, backend, STORE, at(9));
    await endBreakFor(SELLER, backend, STORE, at(9, 20));
    await expect(startBreakFor(SELLER, backend, STORE, at(10))).rejects.toThrow(/limit przerw/);
    // podgląd nie może wziąć przerwy ani rozpocząć pracy
    await expect(startWorkFor(VIEWER, backend, STORE, at(10))).rejects.toThrow(WORK_OPERATE_MESSAGE);
  });

  it("ustawienia pracy zapisuje tylko właściciel", async () => {
    const { backend } = fakeBackend();
    await expect(saveWorkSettingsForOwner(MANAGER, backend, STORE, DEFAULT_WORK_SETTINGS)).rejects.toThrow(PAY_EDIT_MESSAGE);
    const saved = await saveWorkSettingsForOwner(OWNER, backend, STORE, { maxBreaksPerShift: 3, maxBreakMinutes: 45, splitWorkEnabled: true });
    expect(saved).toEqual({ maxBreaksPerShift: 3, maxBreakMinutes: 45, splitWorkEnabled: true });
    expect(await loadWorkSettings(backend, STORE)).toEqual(saved);
  });
});

/* ------------------------------ raport: oddanie, 3 dni, decyzja ------------------------------ */

describe("raport zmiany: edycja, oddanie, termin 3 dni, zatwierdzenie i odrzucenie", () => {
  async function closedShift() {
    const fb = fakeBackend({ receipts: [receipt({ createdAt: iso(at(9)) })] });
    await openShiftFor(MANAGER, fb.backend, STORE, at(8));
    await startWorkFor(SELLER, fb.backend, STORE, at(8));
    await endWorkFor(SELLER, fb.backend, STORE, at(16));
    const closed = await closeShiftFor(MANAGER, fb.backend, STORE, at(16));
    return { ...fb, closed };
  }

  it("menedżer poprawia godziny i notatkę, oddaje raport; termin = 3 dni", async () => {
    const { backend, shifts, closed } = await closedShift();
    expect(closed.report!.staff[0].hours).toBe(8);

    // sprzedawca nie odda raportu
    await expect(submitReportFor(SELLER, backend, closed, {}, at(16, 5))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    // złe godziny
    await expect(submitReportFor(MANAGER, backend, closed, { hours: { [SELLER.id]: 99 } }, at(16, 5))).rejects.toThrow(/od 0 do 48/);

    const submitted = await submitReportFor(MANAGER, backend, closed, { hours: { [SELLER.id]: 7.5 }, note: "  Kasia wyszła 30 min wcześniej  " }, at(16, 5));
    const r = submitted.report!;
    expect(r.status).toBe("submitted");
    expect(r.staff[0].hours).toBe(7.5);
    expect(r.totalHours).toBe(7.5);
    expect(r.note).toBe("Kasia wyszła 30 min wcześniej");
    expect(r.submittedAt).toBe(iso(at(16, 5)));
    expect(r.dueAt).toBe(reportDueAt(iso(at(16, 5))));
    expect(Date.parse(r.dueAt!) - Date.parse(r.submittedAt!)).toBe(REPORT_REVIEW_DAYS * 86_400_000);
    expect(shifts.get(closed.id)!.report!.status).toBe("submitted");

    // drugi raz nie można oddać tego samego raportu
    await expect(submitReportFor(MANAGER, backend, submitted, {}, at(16, 10))).rejects.toThrow(/już oddany/);
  });

  it("po 3 dniach raport pokazuje się jako „po terminie” i dalej czeka na decyzję", async () => {
    const { backend, closed } = await closedShift();
    const submitted = await submitReportFor(MANAGER, backend, closed, {}, at(16, 5));
    const r = submitted.report!;
    expect(reportDisplayStatus(r, at(16, 5, 30).getTime())).toBe("submitted");
    expect(reportDisplayStatus(r, new Date(Date.parse(r.dueAt!) - 1000).getTime())).toBe("submitted");
    expect(reportDisplayStatus(r, new Date(Date.parse(r.dueAt!) + 1000).getTime())).toBe("overdue");
    const jan5 = new Date(2027, 0, 5, 12, 0, 0);
    expect(reportDisplayStatus(r, jan5.getTime())).toBe("overdue");
    // po terminie nadal można zatwierdzić
    const approved = await reviewReportFor(OWNER, backend, submitted, "approved", "", jan5);
    expect(approved.report!.status).toBe("approved");
    expect(reportDisplayStatus(approved.report, jan5.getTime())).toBe("approved");
  });

  it("zatwierdza i odrzuca tylko właściciel; odrzucenie wymaga powodu i wraca do menedżera", async () => {
    const { backend, shifts, closed } = await closedShift();
    const submitted = await submitReportFor(MANAGER, backend, closed, {}, at(16, 5));

    // menedżer i sprzedawca nie mogą decydować
    await expect(reviewReportFor(MANAGER, backend, submitted, "approved", "", at(16, 10))).rejects.toThrow(WORK_REVIEW_MESSAGE);
    await expect(reviewReportFor(SELLER, backend, submitted, "approved", "", at(16, 10))).rejects.toThrow(WORK_REVIEW_MESSAGE);

    // odrzucenie bez powodu – błąd
    await expect(reviewReportFor(OWNER, backend, submitted, "rejected", "  ", at(17))).rejects.toThrow(/powód odrzucenia/);

    const rejected = await reviewReportFor(OWNER, backend, submitted, "rejected", "Godziny się nie zgadzają – popraw wg grafiku.", at(17));
    expect(rejected.report!.status).toBe("rejected");
    expect(rejected.report!.rejectReason).toBe("Godziny się nie zgadzają – popraw wg grafiku.");
    expect(rejected.report!.reviewedBy).toBe(OWNER.name);
    expect(reportedStatus(rejected.report!)).toBe("rejected");
    expect(shifts.get(closed.id)!.report!.status).toBe("rejected");

    // odrzucony wraca do menedżera: poprawia i oddaje ponownie
    const resubmitted = await submitReportFor(MANAGER, backend, rejected, { hours: { [SELLER.id]: 8 }, note: "Poprawione wg grafiku" }, at(18));
    expect(resubmitted.report!.status).toBe("submitted");
    expect(resubmitted.report!.note).toBe("Poprawione wg grafiku");
    expect(resubmitted.report!.rejectReason).toBeNull();
    expect(resubmitted.report!.submittedAt).toBe(iso(at(18)));
    expect(resubmitted.report!.dueAt).toBe(reportDueAt(iso(at(18))));
    expect(resubmitted.report!.reviewedAt).toBeNull();
    expect(resubmitted.report!.reviewedBy).toBeNull();

    // ponowne oddanie nie może być cofnięte przez ponowne zatwierdzenie starego obiektu
    await expect(reviewReportFor(OWNER, backend, rejected, "approved", "", at(18, 5))).rejects.toThrow(/nie czeka na decyzję/);

    const approved = await reviewReportFor(OWNER, backend, resubmitted, "approved", "", at(18, 10));
    expect(approved.report!.status).toBe("approved");
    expect(approved.report!.reviewedBy).toBe(OWNER.name);
    expect(approved.report!.reviewedAt).toBe(iso(at(18, 10)));
    await expect(reviewReportFor(OWNER, backend, approved, "rejected", "x", at(18, 15))).rejects.toThrow(/nie czeka na decyzję/);
  });

  it("computeShiftReport: zmiana bez pracy ma pusty raport, a raport nie zależy od kolejności pracowników", () => {
    const report = computeShiftReport({
      shift: { openedAt: iso(at(8)), work: [] },
      closedAt: iso(at(16)),
      receipts: [],
      refunds: [],
      coupons: [],
    });
    expect(report.staff).toEqual([]);
    expect(report.totalHours).toBe(0);
    expect(report.receiptsCount).toBe(0);
    expect(report.status).toBe("draft");
  });
});

function reportedStatus(r: NonNullable<Shift["report"]>) {
  return reportDisplayStatus(r, Date.parse(r.reviewedAt ?? new Date().toISOString()) + 1000);
}

/* ------------------------------ płace ------------------------------ */

describe("płace: stawka godzinowa i premie/dodatki", () => {
  it("wyliczenie: godziny × stawka + premie", () => {
    expect(payForHours(8, 2850, 0)).toEqual({ base: 22800, bonuses: 0, total: 22800 });
    expect(payForHours(7.5, 3000, 5000)).toEqual({ base: 22500, bonuses: 5000, total: 27500 });
    expect(payForHours(0, 3000, 1000)).toEqual({ base: 0, bonuses: 1000, total: 1000 });
    expect(payForHours(-2, 3000, -50)).toEqual({ base: 0, bonuses: 0, total: 0 });
    expect(payForHours(1.255, 1000, 0)).toEqual({ base: 1255, bonuses: 0, total: 1255 });
  });

  it("rozliczenie okresu bierze tylko raporty oddane i zatwierdzone z danego miesiąca", () => {
    const from = periodBounds(2026, 12);
    expect(Date.parse(from.fromIso)).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).getTime());
    expect(Date.parse(from.toIso)).toBe(new Date(2027, 0, 1, 0, 0, 0, 0).getTime());

    const mk = (id: string, closedAt: Date, status: "draft" | "submitted" | "approved" | "rejected", hours: number, staffId = SELLER.id) =>
      ({
        id,
        closedAt: closedAt.toISOString(),
        report: { status, staff: [{ staffId, hours }] },
      }) as unknown as Pick<Shift, "closedAt" | "report">;

    const shifts = [
      mk("a", at(16, 0, 2), "approved", 8),
      mk("b", at(16, 0, 10), "submitted", 7.5),
      mk("c", at(16, 0, 11), "draft", 8),
      mk("d", at(16, 0, 12), "rejected", 8),
      mk("e", new Date(2026, 10, 30, 16), "approved", 8), // listopad
      mk("f", new Date(2027, 0, 1, 10), "approved", 8), // styczeń
      mk("g", at(16, 0, 15), "approved", 8, MANAGER.id), // inny pracownik
    ];
    const calc = calcPeriodPay({ staffId: SELLER.id, hourlyRate: 3000, bonusesTotal: 5000, shifts, ...from });
    expect(calc).toEqual({ hours: 15.5, shifts: 2, base: 46500, bonuses: 5000, total: 51500 });
  });

  it("właściciel ustala stawki i premie (edycja, usuwanie); inni nie mogą", async () => {
    const { backend, payRates, payBonuses } = fakeBackend();
    for (const actor of [MANAGER, SELLER, VIEWER]) {
      await expect(setPayRateForOwner(actor, backend, STORE, SELLER.id, 3000)).rejects.toThrow(PAY_EDIT_MESSAGE);
      await expect(addPayBonusForOwner(actor, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia", amount: 5000, kind: "bonus" })).rejects.toThrow(PAY_EDIT_MESSAGE);
    }
    await expect(setPayRateForOwner(OWNER, backend, STORE, SELLER.id, -10)).rejects.toThrow(/poprawną stawkę/);

    const r1 = await setPayRateForOwner(OWNER, backend, STORE, SELLER.id, 2850, at(9));
    expect(r1.hourlyRate).toBe(2850);
    expect(r1.id).toBe(`pay_${STORE}_${SELLER.id}`);
    // edycja stawki nadpisuje ten sam wiersz (bez duplikatu)
    const r2 = await setPayRateForOwner(OWNER, backend, STORE, SELLER.id, 3000, at(10));
    expect(r2.id).toBe(r1.id);
    expect(payRates.size).toBe(1);
    expect((await backend.listPayRates(STORE))[0].hourlyRate).toBe(3000);

    // premia i dodatek
    await expect(addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "X", amount: 5000, kind: "bonus" })).rejects.toThrow(/nazwę/);
    await expect(addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia", amount: 0, kind: "bonus" })).rejects.toThrow(/kwotę/);
    const b1 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia za sprzedaż", amount: 5000, kind: "bonus" }, at(11));
    const b2 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Dodatek nocny", amount: 2500, kind: "allowance" }, at(11));
    const b3 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: MANAGER.id, name: "Premia menedżera", amount: 10000, kind: "bonus" }, at(11));
    expect(payBonuses.size).toBe(3);
    expect(bonusesTotalFor(await backend.listPayBonuses(STORE), SELLER.id)).toBe(7500);

    // usunięcie premii – tylko właściciel
    await expect(deletePayBonusForOwner(MANAGER, backend, b2.id)).rejects.toThrow(PAY_EDIT_MESSAGE);
    await deletePayBonusForOwner(OWNER, backend, b2.id);
    expect(payBonuses.has(b2.id)).toBe(false);
    expect(bonusesTotalFor(await backend.listPayBonuses(STORE), SELLER.id)).toBe(5000);
    expect([b1.id, b3.id].every((id) => payBonuses.has(id))).toBe(true);
  });
});

/* ------------------------------ uprawnienia ról ------------------------------ */

describe("uprawnienia ról: zmiana, raporty i płace", () => {
  it("kto pracuje, kto zarządza zmianą, kto zatwierdza raport", () => {
    expect(canOperateWork(OWNER)).toBe(true);
    expect(canOperateWork(MANAGER)).toBe(true);
    expect(canOperateWork(SELLER)).toBe(true);
    expect(canOperateWork(VIEWER)).toBe(false);

    expect(canManageShift(OWNER)).toBe(true);
    expect(canManageShift(MANAGER)).toBe(true);
    expect(canManageShift(SELLER)).toBe(false);
    expect(canManageShift(VIEWER)).toBe(false);

    expect(canReviewShiftReport(OWNER)).toBe(true);
    for (const s of [MANAGER, SELLER, VIEWER]) expect(canReviewShiftReport(s)).toBe(false);

    expect(canEditPay(OWNER)).toBe(true);
    for (const s of [MANAGER, SELLER, VIEWER]) expect(canEditPay(s)).toBe(false);

    expect(canViewReports(OWNER)).toBe(true);
    expect(canViewReports(MANAGER)).toBe(true);
    expect(canViewReports(SELLER)).toBe(false);
    expect(canViewReports(VIEWER)).toBe(false);

    expect(canOpenPlace(OWNER)).toBe(true);
    expect(canOpenPlace(MANAGER)).toBe(true);
    expect(canOpenPlace(SELLER)).toBe(true);
    expect(canOpenPlace(VIEWER)).toBe(false);
  });

  it("kto widzi czyj wiersz płac", () => {
    // właściciel widzi wszystkich
    for (const t of ALL_STAFF) expect(canViewPayRow(OWNER, t)).toBe(true);
    // menedżer widzi pracowników (sprzedawców) i siebie, nie widzi innych menedżerów ani właściciela
    expect(canViewPayRow(MANAGER, SELLER)).toBe(true);
    expect(canViewPayRow(MANAGER, SELLER2)).toBe(true);
    expect(canViewPayRow(MANAGER, MANAGER)).toBe(true);
    expect(canViewPayRow(MANAGER, MANAGER2)).toBe(false);
    expect(canViewPayRow(MANAGER, OWNER)).toBe(false);
    expect(canViewPayRow(MANAGER, VIEWER)).toBe(false);
    // sprzedawca widzi tylko siebie
    expect(canViewPayRow(SELLER, SELLER)).toBe(true);
    for (const t of [OWNER, MANAGER, MANAGER2, SELLER2, VIEWER]) expect(canViewPayRow(SELLER, t)).toBe(false);
    // podgląd nie widzi niczego
    for (const t of ALL_STAFF) expect(canViewPayRow(VIEWER, t)).toBe(false);
    expect(canViewPayRow(null, SELLER)).toBe(false);
    expect(canViewPayRow(MANAGER, null)).toBe(false);
  });

  it("zakładki „Zmiana” i „Płace” zależne od roli", () => {
    const ids = (role: Staff["role"]) => tabsForRole(role).map((t) => t.id);
    for (const role of ["owner", "manager", "seller"] as const) {
      expect(ids(role)).toContain("zmiana");
      expect(ids(role)).toContain("place");
    }
    expect(ids("viewer")).not.toContain("zmiana");
    expect(ids("viewer")).not.toContain("place");
    // reszta zakładek bez zmian
    expect(ids("owner")).toEqual(expect.arrayContaining(["sprzedaz", "zwroty", "produkty", "promocje", "auto", "kupony", "klienci", "pracownicy", "raporty", "karty", "historia", "ustawienia"]));
    expect(ids("manager")).toEqual(expect.arrayContaining(["sprzedaz", "zwroty", "produkty", "promocje", "auto", "kupony", "klienci", "historia"]));
    expect(ids("seller")).toEqual(expect.arrayContaining(["sprzedaz", "historia"]));
    expect(ids("viewer")).toEqual(["raporty"]);
  });

  it("strażnicy działają też w warstwie danych (akcje), nie tylko w UI", async () => {
    const { backend } = fakeBackend();
    // podgląd nie może pracować ani otwierać zmiany
    await expect(startWorkFor(VIEWER, backend, STORE, at(8))).rejects.toThrow(WORK_OPERATE_MESSAGE);
    await expect(openShiftFor(VIEWER, backend, STORE, at(8))).rejects.toThrow(WORK_MANAGE_MESSAGE);

    // sprzedawca może pracować, ale nie zarządza zmianą
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await expect(startWorkFor(SELLER, backend, STORE, at(8))).resolves.toBeTruthy();
    await expect(endWorkFor(SELLER, backend, STORE, at(16))).resolves.toBeTruthy();
    await expect(endWorkFor(SELLER, backend, STORE, at(16, 5))).rejects.toThrow(/nie jest rozpoczęta/);
    await expect(startBreakFor(SELLER, backend, STORE, at(16, 10))).rejects.toThrow(/zakończona/);
    await expect(closeShiftFor(SELLER, backend, STORE, at(16))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    await expect(saveWorkSettingsForOwner(SELLER, backend, STORE, DEFAULT_WORK_SETTINGS)).rejects.toThrow(PAY_EDIT_MESSAGE);
    await expect(setPayRateForOwner(SELLER, backend, STORE, SELLER.id, 5000)).rejects.toThrow(PAY_EDIT_MESSAGE);

    // właściciel może wszystko
    const closed = await closeShiftFor(OWNER, backend, STORE, at(16));
    const submitted = await submitReportFor(OWNER, backend, closed, {}, at(16, 5));
    await expect(reviewReportFor(MANAGER, backend, submitted, "approved", "", at(16, 10))).rejects.toThrow(WORK_REVIEW_MESSAGE);
    await expect(reviewReportFor(OWNER, backend, submitted, "approved", "", at(16, 10))).resolves.toBeTruthy();
    await expect(setPayRateForOwner(OWNER, backend, STORE, MANAGER.id, 3500)).resolves.toMatchObject({ hourlyRate: 3500 });
  });
});
