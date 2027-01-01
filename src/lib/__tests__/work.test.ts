import { describe, expect, it } from "vitest";
import { tabsForRole } from "@/components/pos/ctx";
import type { Backend } from "@/lib/backend";
import {
  canEditPay,
  canManageOvertime,
  canManageShift,
  canOperateWork,
  canOpenPayouts,
  canOpenPlace,
  canReviewShiftReport,
  canTrackWork,
  canViewBonusList,
  canViewPayRow,
  canViewReports,
  canViewRoleRate,
  OWNER_NO_PAY_MESSAGE,
  OVERTIME_MANAGE_MESSAGE,
  PAY_EDIT_MESSAGE,
  PAYOUT_MESSAGE,
  WORK_MANAGE_MESSAGE,
  WORK_OPERATE_MESSAGE,
  WORK_REVIEW_MESSAGE,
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
  dayKeyOf,
  DEFAULT_WORK_SETTINGS,
  entryBreakdown,
  entryBreakMs,
  entryWorkByDay,
  entryWorkMs,
  isOnBreak,
  isWorking,
  normalizeWorkSettings,
  overtimeGrantedMinutes,
  payForHours,
  payForWork,
  payPeriodBounds,
  periodBounds,
  poolRemainingMinutes,
  poolUsedMinutes,
  reportDisplayStatus,
  reportDueAt,
  REPORT_REVIEW_DAYS,
  bonusesTotalFor,
  roleRateFor,
  workGate,
  WORK_GATE_MESSAGES,
} from "@/lib/work";
import {
  addOvertimeGrantFor,
  addPayBonusForOwner,
  assertCanUseRegisterFor,
  closeShiftFor,
  deletePayBonusForOwner,
  endBreakFor,
  endWorkFor,
  getWorkGateFor,
  loadOvertimeGrants,
  loadPayBonusesView,
  loadWorkSettings,
  openShiftFor,
  removeOvertimeGrantFor,
  respondOvertimeGrantFor,
  reviewReportFor,
  saveWorkSettingsForOwner,
  setRoleRateForOwner,
  startBreakFor,
  startWorkFor,
  submitReportFor,
  WORK_SETTINGS_KEY,
  type WorkActor,
} from "@/lib/work-actions";
import type { Coupon, OvertimeGrant, PayBonus, PayRate, Receipt, Refund, Shift, ShiftWorkEntry, Staff, WorkSettings } from "@/lib/types";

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

// 30 grudnia 2026 to środa; tydzień: pon. 28.12.2026 – niedz. 3.01.2027.
const at = (h: number, m = 0, day = 30) => new Date(2026, 11, day, h, m, 0, 0);
const iso = (d: Date) => d.toISOString();

const RATES_SETTINGS: WorkSettings = {
  ...DEFAULT_WORK_SETTINGS,
  dailyMaxMinutes: 480,
  overtimeMultiplierPercent: 150,
  weeklyOvertimePoolMinutes: 600,
  roleRates: { seller: 3000, manager: 4000 },
};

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
    async listStaff(storeId: string) {
      return ALL_STAFF.filter((s) => s.storeId === storeId);
    },
    async listStaffPublic(storeId: string) {
      return ALL_STAFF.filter((s) => s.storeId === storeId).map((s) => ({ ...s, pinHash: "", cardCode: null }));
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
  const settings: WorkSettings = { ...DEFAULT_WORK_SETTINGS, maxBreaksPerShift: 2, maxBreakMinutes: 30, splitWorkEnabled: false };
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
    const manyBreaks: WorkSettings = { ...DEFAULT_WORK_SETTINGS, maxBreaksPerShift: 5, maxBreakMinutes: 30, splitWorkEnabled: false };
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
    const noBreaks: WorkSettings = { ...DEFAULT_WORK_SETTINGS, maxBreaksPerShift: 0, maxBreakMinutes: 30, splitWorkEnabled: false };
    expect(canTakeBreak(workingEntry(), noBreaks, at(9).getTime())).toBe(false);
    const noMinutes: WorkSettings = { ...DEFAULT_WORK_SETTINGS, maxBreaksPerShift: 2, maxBreakMinutes: 0, splitWorkEnabled: false };
    expect(canTakeBreak(workingEntry(), noMinutes, at(9).getTime())).toBe(false);
  });

  it("normalizeWorkSettings pilnuje domyślnych i zakresów (także limit dzienny, nadgodziny, stawki ról)", () => {
    expect(normalizeWorkSettings(null)).toEqual(DEFAULT_WORK_SETTINGS);
    expect(DEFAULT_WORK_SETTINGS.dailyMaxMinutes).toBe(480);
    expect(DEFAULT_WORK_SETTINGS.overtimeMultiplierPercent).toBe(150);
    expect(DEFAULT_WORK_SETTINGS.weeklyOvertimePoolMinutes).toBe(600);
    const n = normalizeWorkSettings({
      maxBreaksPerShift: 99,
      maxBreakMinutes: -5,
      splitWorkEnabled: 1,
      dailyMaxMinutes: 9999,
      overtimeMultiplierPercent: 50,
      weeklyOvertimePoolMinutes: 99999,
      roleRates: { seller: 2850, manager: -5 },
    });
    expect(n).toEqual({
      maxBreaksPerShift: 20,
      maxBreakMinutes: 0,
      splitWorkEnabled: true,
      dailyMaxMinutes: 1440,
      overtimeMultiplierPercent: 100,
      weeklyOvertimePoolMinutes: 10_000,
      roleRates: { seller: 2850, manager: 0 },
    });
  });
});

/* ------------------------------ blokada pracy przed startem i po końcu ------------------------------ */

describe("blokada kasy przed startem i po zakończeniu pracy (brama pracy)", () => {
  it("menedżer i sprzedawca nie mogą korzystać z kasy przed startem, po końcu ani na przerwie", () => {
    const empty: Shift = { closedAt: null, work: [] } as unknown as Shift;
    // brak otwartej zmiany
    const noShift = workGate(null, SELLER, RATES_SETTINGS, [], at(9).getTime());
    expect(noShift.ok).toBe(false);
    expect(noShift.reason).toBe(WORK_GATE_MESSAGES.noShift);
    expect(workGate({ closedAt: iso(at(16)), work: [] } as unknown as Shift, MANAGER, RATES_SETTINGS, [], at(9).getTime()).ok).toBe(false);

    // zmiana otwarta, ale nikt nie kliknął Start pracy
    for (const who of [SELLER, MANAGER]) {
      const g = workGate(empty, who, RATES_SETTINGS, [], at(9).getTime());
      expect(g.ok).toBe(false);
      expect(g.reason).toBe(WORK_GATE_MESSAGES.notStarted);
      expect(g.reason).toMatch(/Rozpocznij pracę/);
    }

    // sprzedawca pracuje, menedżer jeszcze nie
    const started: Shift = {
      closedAt: null,
      work: [entry({ segments: [{ start: iso(at(8)), end: null }] })],
    } as unknown as Shift;
    expect(workGate(started, SELLER, RATES_SETTINGS, [], at(9).getTime()).ok).toBe(true);
    expect(workGate(started, MANAGER, RATES_SETTINGS, [], at(9).getTime()).ok).toBe(false);

    // przerwa blokuje kasę
    const onBreak: Shift = {
      closedAt: null,
      work: [entry({ segments: [{ start: iso(at(8)), end: null }], breaks: [{ start: iso(at(9)), end: null }] })],
    } as unknown as Shift;
    const gBreak = workGate(onBreak, SELLER, RATES_SETTINGS, [], at(9, 15).getTime());
    expect(gBreak.ok).toBe(false);
    expect(gBreak.reason).toBe(WORK_GATE_MESSAGES.onBreak);

    // po kliknięciu Koniec pracy kasa jest zablokowana
    const ended: Shift = {
      closedAt: null,
      work: [entry({ segments: [{ start: iso(at(8)), end: iso(at(10)) }], ended: true, endedAt: iso(at(10)) })],
    } as unknown as Shift;
    const gEnd = workGate(ended, SELLER, RATES_SETTINGS, [], at(11).getTime());
    expect(gEnd.ok).toBe(false);
    expect(gEnd.reason).toBe(WORK_GATE_MESSAGES.ended);
    expect(gEnd.reason).toMatch(/Zakończyłeś pracę/);

    // podgląd raportów nie ma dostępu do kasy
    expect(workGate(started, VIEWER, RATES_SETTINGS, [], at(9).getTime()).ok).toBe(false);
  });

  it("właściciel nie ma płacy: kasa działa bez startu pracy i bez wpisu czasu pracy", () => {
    const empty: Shift = { closedAt: null, work: [] } as unknown as Shift;
    expect(workGate(empty, OWNER, RATES_SETTINGS, [], at(9).getTime()).ok).toBe(true);
    // bez otwartej zmiany właściciel też musi ją otworzyć
    expect(workGate(null, OWNER, RATES_SETTINGS, [], at(9).getTime()).ok).toBe(false);
    expect(roleRateFor(RATES_SETTINGS, "owner")).toBe(0);
  });

  it("akcje blokują start pracy i kasę przed otwarciem zmiany oraz po końcu pracy", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await expect(startWorkFor(SELLER, backend, STORE, at(8))).rejects.toThrow(/Brak otwartej zmiany/);
    await expect(getWorkGateFor(backend, STORE, SELLER, at(8))).resolves.toMatchObject({ ok: false, reason: WORK_GATE_MESSAGES.noShift });

    await openShiftFor(MANAGER, backend, STORE, at(8));
    await expect(assertCanUseRegisterFor(SELLER, backend, STORE, at(8))).rejects.toThrow(/Rozpocznij pracę/);
    await expect(assertCanUseRegisterFor(MANAGER, backend, STORE, at(8))).rejects.toThrow(/Rozpocznij pracę/);
    await expect(assertCanUseRegisterFor(OWNER, backend, STORE, at(8))).resolves.toBeUndefined();

    await startWorkFor(SELLER, backend, STORE, at(8));
    await expect(assertCanUseRegisterFor(SELLER, backend, STORE, at(9))).resolves.toBeUndefined();
    await startBreakFor(SELLER, backend, STORE, at(9));
    await expect(assertCanUseRegisterFor(SELLER, backend, STORE, at(9, 5))).rejects.toThrow(/na przerwie/);
    await endBreakFor(SELLER, backend, STORE, at(9, 10));
    await endWorkFor(SELLER, backend, STORE, at(10));
    await expect(assertCanUseRegisterFor(SELLER, backend, STORE, at(11))).rejects.toThrow(/Zakończyłeś pracę/);
    await expect(getWorkGateFor(backend, STORE, SELLER, at(11))).resolves.toMatchObject({ ok: false, reason: WORK_GATE_MESSAGES.ended });
  });

  it("właściciel nie może rozpocząć pracy (nie ma płacy), a jego wpis nie trafia do raportu godzin", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await openShiftFor(OWNER, backend, STORE, at(8));
    await expect(startWorkFor(OWNER, backend, STORE, at(8))).rejects.toThrow(OWNER_NO_PAY_MESSAGE);
    const report = computeShiftReport({
      shift: {
        openedAt: iso(at(8)),
        work: [
          { ...entry({ staffId: OWNER.id, staffName: OWNER.name, role: "owner", segments: [{ start: iso(at(8)), end: iso(at(12)) }], ended: true }), role: "owner" },
          entry({ segments: [{ start: iso(at(8)), end: iso(at(12)) }], ended: true }),
        ],
      },
      closedAt: iso(at(12)),
      receipts: [],
      refunds: [],
      coupons: [],
      settings: RATES_SETTINGS,
    });
    expect(report.staff).toHaveLength(1);
    expect(report.staff[0].staffId).toBe(SELLER.id);
    expect(report.totalHours).toBe(4);
  });
});

/* ------------------------------ dzienny limit i nadgodziny ------------------------------ */

describe("dzienny limit godzin i nadgodziny z tygodniową pulą", () => {
  it("po dziennym limicie nadgodziny liczą się tylko w ramach zlecenia, reszta czasu nie jest liczona", () => {
    const e = entry({ segments: [{ start: iso(at(8)), end: iso(at(18)) }], ended: true }); // 10 h
    // bez zleconych nadgodzin: 8 h zwykłe, 2 h ponad limit nie liczone
    const noGrant = entryBreakdown(e, RATES_SETTINGS, [], at(18).getTime());
    expect(noGrant).toEqual({ workMs: 10 * 3_600_000, regularMs: 8 * 3_600_000, overtimeMs: 0, skippedMs: 2 * 3_600_000 });

    // zlecenie 60 min na ten dzień: 1 h nadgodzin, 1 h nie liczone
    const grant: OvertimeGrant = {
      id: "g1",
      storeId: STORE,
      staffId: SELLER.id,
      day: "2026-12-30",
      minutes: 60,
      grantedById: MANAGER.id,
      grantedByName: MANAGER.name,
      createdAt: iso(at(16)),
    };
    const withGrant = entryBreakdown(e, RATES_SETTINGS, [grant], at(18).getTime());
    expect(withGrant).toEqual({ workMs: 10 * 3_600_000, regularMs: 8 * 3_600_000, overtimeMs: 1 * 3_600_000, skippedMs: 1 * 3_600_000 });

    // zlecenie 180 min: 2 h nadgodzin, nic nie wypada
    const big = entryBreakdown(e, RATES_SETTINGS, [{ ...grant, minutes: 180 }], at(18).getTime());
    expect(big).toEqual({ workMs: 10 * 3_600_000, regularMs: 8 * 3_600_000, overtimeMs: 2 * 3_600_000, skippedMs: 0 });

    // bez dziennego limitu (0) wszystko jest zwykłe
    const noLimit = entryBreakdown(e, { ...RATES_SETTINGS, dailyMaxMinutes: 0 }, [], at(18).getTime());
    expect(noLimit).toEqual({ workMs: 10 * 3_600_000, regularMs: 10 * 3_600_000, overtimeMs: 0, skippedMs: 0 });
  });

  it("limit dzienny liczy się na osobę (czas każdej osoby liczony osobno)", () => {
    const sellerEntry = entry({ segments: [{ start: iso(at(8)), end: iso(at(16)) }], ended: true }); // 8 h
    const managerEntry = entry({ staffId: MANAGER.id, staffName: MANAGER.name, role: "manager", segments: [{ start: iso(at(8)), end: iso(at(14)) }], ended: true }); // 6 h
    expect(entryBreakdown(sellerEntry, RATES_SETTINGS, [], at(16).getTime()).regularMs).toBe(8 * 3_600_000);
    expect(entryBreakdown(managerEntry, RATES_SETTINGS, [], at(16).getTime()).regularMs).toBe(6 * 3_600_000);
    // ten sam pracownik, inny dzień – limit liczy się od nowa
    const nextDay = entry({ segments: [{ start: iso(at(8, 0, 31)), end: iso(at(12, 0, 31)) }], ended: true });
    expect(entryWorkByDay(nextDay, at(12, 0, 31).getTime())).toEqual({ "2026-12-31": 4 * 3_600_000 });
    expect(entryBreakdown(nextDay, RATES_SETTINGS, [], at(12, 0, 31).getTime())).toMatchObject({ regularMs: 4 * 3_600_000, overtimeMs: 0, skippedMs: 0 });
  });

  it("po osiągnięciu dziennego limitu kasa blokuje się bez nadgodzin; zlecenie nadgodzin odblokowuje do wyczerpania", () => {
    const working: Shift = {
      closedAt: null,
      work: [entry({ segments: [{ start: iso(at(8)), end: null }] })],
    } as unknown as Shift;
    const limitAt = at(16); // 8 h
    const g1 = workGate(working, SELLER, RATES_SETTINGS, [], limitAt.getTime());
    expect(g1.ok).toBe(false);
    expect(g1.dailyLimitReached).toBe(true);
    expect(g1.reason).toBe(WORK_GATE_MESSAGES.dailyLimit);

    // przed limitem kasa działa
    expect(workGate(working, SELLER, RATES_SETTINGS, [], at(15, 30).getTime()).ok).toBe(true);

    // zlecenie 60 min: przy 16:30 nadal można pracować (0,5 h nadgodzin z 1 h)
    const grant: OvertimeGrant = {
      id: "g1",
      storeId: STORE,
      staffId: SELLER.id,
      day: "2026-12-30",
      minutes: 60,
      grantedById: MANAGER.id,
      grantedByName: MANAGER.name,
      createdAt: iso(at(16)),
    };
    expect(workGate(working, SELLER, RATES_SETTINGS, [grant], at(16, 30).getTime()).ok).toBe(true);
    // po wykorzystaniu zleconej godziny (17:00) kasa znowu się blokuje
    const g2 = workGate(working, SELLER, RATES_SETTINGS, [grant], at(17, 5).getTime());
    expect(g2.ok).toBe(false);
    expect(g2.dailyLimitReached).toBe(true);
  });

  it("menedżer zleca nadgodziny z tygodniowej puli; nie można przekroczyć puli tygodnia", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await startWorkFor(MANAGER, backend, STORE, at(8, 5));

    // sprzedawca, podgląd i właściciel jako cel – tylko płatne role
    await expect(addOvertimeGrantFor(SELLER, backend, STORE, { staffId: SELLER.id, minutes: 30 }, at(16))).rejects.toThrow(OVERTIME_MANAGE_MESSAGE);
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: OWNER.id, minutes: 30 }, at(16))).rejects.toThrow(OWNER_NO_PAY_MESSAGE);
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: VIEWER.id, minutes: 30 }, at(16))).rejects.toThrow(OWNER_NO_PAY_MESSAGE);
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER.id, minutes: 0 }, at(16))).rejects.toThrow(/od 0,25 do 12/);

    // zlecenie 60 min na środę 30.12
    const g1 = await addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER.id, minutes: 60, day: "2026-12-30" }, at(16));
    expect(g1).toMatchObject({ staffId: SELLER.id, day: "2026-12-30", minutes: 60, grantedByName: MANAGER.name });
    let grants = await loadOvertimeGrants(backend, STORE, at(16));
    // nowe zlecenie jest oczekujące – rezerwuje wspólną pulę, ale nie jest jeszcze zlecone
    expect(g1.status).toBe("pending");
    expect(overtimeGrantedMinutes(grants, SELLER.id, "2026-12-30", at(16).getTime())).toBe(0);
    expect(poolUsedMinutes(grants, SELLER.id, "2026-12-30", at(16).getTime())).toBe(60);
    expect(poolRemainingMinutes(grants, SELLER.id, "2026-12-30", RATES_SETTINGS, at(16).getTime())).toBe(540);

    // za duże zlecenie w tym samym tygodniu – błąd z pozostałą pulą (w godzinach)
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER.id, minutes: 600, day: "2026-12-31" }, at(16))).rejects.toThrow(/Zostało tylko 9 godz/);
    // inny dzień tego samego tygodnia (31.12) – 540 min wyczerpuje wspólną pulę
    await addOvertimeGrantFor(OWNER, backend, STORE, { staffId: SELLER.id, minutes: 540, day: "2026-12-31" }, at(16));
    grants = await loadOvertimeGrants(backend, STORE, at(16));
    expect(poolRemainingMinutes(grants, SELLER.id, "2026-12-30", RATES_SETTINGS, at(16).getTime())).toBe(0);
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER.id, minutes: 15, day: "2027-01-02" }, at(16))).rejects.toThrow(/wyczerpana/);

    // wspólna pula: drugi sprzedawca nie dostanie godzin, gdy pula tygodnia jest wyczerpana
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER2.id, minutes: 120, day: "2026-12-30" }, at(16))).rejects.toThrow(/wyczerpana/);
    // nowy tydzień (poniedziałek 4.01.2027) – pula znowu pełna
    await addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER.id, minutes: 60, day: "2027-01-04" }, at(16));
    grants = await loadOvertimeGrants(backend, STORE, at(16));
    expect(poolRemainingMinutes(grants, SELLER.id, "2027-01-04", RATES_SETTINGS, at(16).getTime())).toBe(540);

    // cofnięcie zlecenia wraca do puli
    await expect(removeOvertimeGrantFor(SELLER, backend, STORE, g1.id, at(16))).rejects.toThrow(OVERTIME_MANAGE_MESSAGE);
    await removeOvertimeGrantFor(MANAGER, backend, STORE, g1.id, at(16));
    grants = await loadOvertimeGrants(backend, STORE, at(16));
    expect(poolUsedMinutes(grants, SELLER.id, "2026-12-30", at(16).getTime())).toBe(540);
  });

  it("pula 0 wyłącza zlecanie; brak ustawień pracy daje domyślny limit 8 h i mnożnik 1,5", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { ...DEFAULT_WORK_SETTINGS, weeklyOvertimePoolMinutes: 0 } } });
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await expect(addOvertimeGrantFor(MANAGER, backend, STORE, { staffId: SELLER.id, minutes: 60 }, at(16))).rejects.toThrow(/nie ustawił puli nadgodzin/);
    const ws = await loadWorkSettings(fakeBackend().backend, STORE);
    expect(ws.dailyMaxMinutes).toBe(480);
    expect(ws.overtimeMultiplierPercent).toBe(150);
    expect(ws.weeklyOvertimePoolMinutes).toBe(600);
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

    await expect(openShiftFor(SELLER, backend, STORE, at(8))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    const shift = await openShiftFor(MANAGER, backend, STORE, at(8));
    expect(shift.openedByName).toBe(MANAGER.name);
    expect(shift.closedAt).toBeNull();
    await expect(openShiftFor(OWNER, backend, STORE, at(8, 5))).rejects.toThrow(/już otwarta/);

    let cur = await startWorkFor(SELLER, backend, STORE, at(8));
    await expect(startWorkFor(SELLER, backend, STORE, at(8, 5))).rejects.toThrow(/już rozpoczęta/);
    cur = await startBreakFor(SELLER, backend, STORE, at(10));
    expect(isOnBreak(cur.work.find((w) => w.staffId === SELLER.id))).toBe(true);
    await expect(startBreakFor(SELLER, backend, STORE, at(10, 5))).rejects.toThrow(/już na przerwie/);
    cur = await endBreakFor(SELLER, backend, STORE, at(10, 15));
    expect(isOnBreak(cur.work.find((w) => w.staffId === SELLER.id))).toBe(false);
    cur = await startWorkFor(MANAGER, backend, STORE, at(9));
    cur = await endWorkFor(MANAGER, backend, STORE, at(13));
    cur = await endWorkFor(SELLER, backend, STORE, at(16));

    const sellerEntry = cur.work.find((w) => w.staffId === SELLER.id)!;
    expect(sellerEntry.ended).toBe(true);
    expect(entryWorkMs(sellerEntry, at(16).getTime())).toBe((8 * 60 - 15) * 60_000); // 8 h bez 15 min przerwy
    expect(entryBreakMs(sellerEntry, at(16).getTime())).toBe(15 * 60_000);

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
    expect(sRow.regularHours).toBe(7.75);
    expect(sRow.overtimeHours).toBe(0);
    expect(sRow.skippedHours).toBe(0);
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
    const { backend, settings } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { ...RATES_SETTINGS, splitWorkEnabled: true } } });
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

    const fb2 = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { ...RATES_SETTINGS, splitWorkEnabled: false } } });
    await openShiftFor(MANAGER, fb2.backend, STORE, at(8));
    await startWorkFor(SELLER, fb2.backend, STORE, at(8));
    await endWorkFor(SELLER, fb2.backend, STORE, at(10));
    await expect(startWorkFor(SELLER, fb2.backend, STORE, at(11))).rejects.toThrow(/odcinkach jest wyłączona/);
    closed = await closeShiftFor(MANAGER, fb2.backend, STORE, at(14));
    expect(closed.report!.staff[0].hours).toBe(2);
  });

  it("limity przerw działają też w akcjach (blokada po limicie)", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: { ...RATES_SETTINGS, maxBreaksPerShift: 1, maxBreakMinutes: 15, splitWorkEnabled: false } } });
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await startWorkFor(SELLER, backend, STORE, at(8));
    await startBreakFor(SELLER, backend, STORE, at(9));
    await endBreakFor(SELLER, backend, STORE, at(9, 20));
    await expect(startBreakFor(SELLER, backend, STORE, at(10))).rejects.toThrow(/limit przerw/);
    await expect(startWorkFor(VIEWER, backend, STORE, at(10))).rejects.toThrow(WORK_OPERATE_MESSAGE);
  });

  it("zamknięcie zmiany liczy nadgodziny z uwzględnieniem zleceń i limitu dziennego", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await openShiftFor(MANAGER, backend, STORE, at(8));
    await startWorkFor(SELLER, backend, STORE, at(8));
    await endWorkFor(SELLER, backend, STORE, at(18)); // 10 h: 8 h zwykłe + 2 h ponad limit
    let closed = await closeShiftFor(MANAGER, backend, STORE, at(18));
    expect(closed.report!.staff[0]).toMatchObject({ regularHours: 8, overtimeHours: 0, skippedHours: 2, hours: 8 });

    const fb2 = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await openShiftFor(MANAGER, fb2.backend, STORE, at(8));
    await startWorkFor(SELLER, fb2.backend, STORE, at(8));
    const g = await addOvertimeGrantFor(OWNER, fb2.backend, STORE, { staffId: SELLER.id, minutes: 90, day: "2026-12-30" }, at(17));
    await respondOvertimeGrantFor(SELLER, fb2.backend, STORE, g.id, true, at(17, 5));
    await endWorkFor(SELLER, fb2.backend, STORE, at(18));
    closed = await closeShiftFor(MANAGER, fb2.backend, STORE, at(18));
    expect(closed.report!.staff[0]).toMatchObject({ regularHours: 8, overtimeHours: 1.5, skippedHours: 0.5, hours: 9.5 });
    expect(closed.report!.staff[0].workMs).toBe(10 * 3_600_000);
  });

  it("ustawienia pracy zapisuje tylko właściciel", async () => {
    const { backend } = fakeBackend();
    await expect(saveWorkSettingsForOwner(MANAGER, backend, STORE, DEFAULT_WORK_SETTINGS)).rejects.toThrow(PAY_EDIT_MESSAGE);
    const saved = await saveWorkSettingsForOwner(OWNER, backend, STORE, {
      ...DEFAULT_WORK_SETTINGS,
      maxBreaksPerShift: 3,
      maxBreakMinutes: 45,
      splitWorkEnabled: true,
      dailyMaxMinutes: 420,
      overtimeMultiplierPercent: 175,
      weeklyOvertimePoolMinutes: 480,
    });
    expect(saved).toMatchObject({ maxBreaksPerShift: 3, maxBreakMinutes: 45, splitWorkEnabled: true, dailyMaxMinutes: 420, overtimeMultiplierPercent: 175, weeklyOvertimePoolMinutes: 480 });
    expect(await loadWorkSettings(backend, STORE)).toEqual(saved);
  });
});

/* ------------------------------ raport: oddanie, 3 dni, decyzja ------------------------------ */

describe("raport zmiany: edycja, oddanie, termin 3 dni, zatwierdzenie i odrzucenie", () => {
  async function closedShift() {
    const fb = fakeBackend({ receipts: [receipt({ createdAt: iso(at(9)) })], settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await openShiftFor(MANAGER, fb.backend, STORE, at(8));
    await startWorkFor(SELLER, fb.backend, STORE, at(8));
    await endWorkFor(SELLER, fb.backend, STORE, at(16));
    const closed = await closeShiftFor(MANAGER, fb.backend, STORE, at(16));
    return { ...fb, closed };
  }

  it("menedżer poprawia godziny i notatkę, oddaje raport; termin = 3 dni", async () => {
    const { backend, shifts, closed } = await closedShift();
    expect(closed.report!.staff[0].hours).toBe(8);

    await expect(submitReportFor(SELLER, backend, closed, {}, at(16, 5))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    await expect(submitReportFor(MANAGER, backend, closed, { hours: { [SELLER.id]: 99 } }, at(16, 5))).rejects.toThrow(/od 0 do 48/);

    const submitted = await submitReportFor(MANAGER, backend, closed, { hours: { [SELLER.id]: 7.5 }, note: "  Kasia wyszła 30 min wcześniej  " }, at(16, 5));
    const r = submitted.report!;
    expect(r.status).toBe("submitted");
    expect(r.staff[0].hours).toBe(7.5);
    expect(r.staff[0].regularHours).toBe(7.5);
    expect(r.staff[0].overtimeHours).toBe(0);
    expect(r.totalHours).toBe(7.5);
    expect(r.note).toBe("Kasia wyszła 30 min wcześniej");
    expect(r.submittedAt).toBe(iso(at(16, 5)));
    expect(r.dueAt).toBe(reportDueAt(iso(at(16, 5))));
    expect(Date.parse(r.dueAt!) - Date.parse(r.submittedAt!)).toBe(REPORT_REVIEW_DAYS * 86_400_000);
    expect(shifts.get(closed.id)!.report!.status).toBe("submitted");

    await expect(submitReportFor(MANAGER, backend, submitted, {}, at(16, 10))).rejects.toThrow(/już oddany/);
  });

  it("menedżer poprawia osobno godziny zwykłe i nadgodziny", async () => {
    const { backend, closed } = await closedShift();
    await expect(submitReportFor(MANAGER, backend, closed, { regular: { [SELLER.id]: 8 }, overtime: { [SELLER.id]: 60 } }, at(16, 5))).rejects.toThrow(/od 0 do 48/);
    const submitted = await submitReportFor(MANAGER, backend, closed, { regular: { [SELLER.id]: 7 }, overtime: { [SELLER.id]: 1.5 } }, at(16, 5));
    expect(submitted.report!.staff[0]).toMatchObject({ regularHours: 7, overtimeHours: 1.5, hours: 8.5 });
    expect(submitted.report!.totalHours).toBe(8.5);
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
    const approved = await reviewReportFor(OWNER, backend, submitted, "approved", "", jan5);
    expect(approved.report!.status).toBe("approved");
    expect(reportDisplayStatus(approved.report, jan5.getTime())).toBe("approved");
  });

  it("zatwierdza i odrzuca tylko właściciel; odrzucenie wymaga powodu i wraca do menedżera", async () => {
    const { backend, shifts, closed } = await closedShift();
    const submitted = await submitReportFor(MANAGER, backend, closed, {}, at(16, 5));

    await expect(reviewReportFor(MANAGER, backend, submitted, "approved", "", at(16, 10))).rejects.toThrow(WORK_REVIEW_MESSAGE);
    await expect(reviewReportFor(SELLER, backend, submitted, "approved", "", at(16, 10))).rejects.toThrow(WORK_REVIEW_MESSAGE);
    await expect(reviewReportFor(OWNER, backend, submitted, "rejected", "  ", at(17))).rejects.toThrow(/powód odrzucenia/);

    const rejected = await reviewReportFor(OWNER, backend, submitted, "rejected", "Godziny się nie zgadzają – popraw wg grafiku.", at(17));
    expect(rejected.report!.status).toBe("rejected");
    expect(rejected.report!.rejectReason).toBe("Godziny się nie zgadzają – popraw wg grafiku.");
    expect(rejected.report!.reviewedBy).toBe(OWNER.name);
    expect(shifts.get(closed.id)!.report!.status).toBe("rejected");

    const resubmitted = await submitReportFor(MANAGER, backend, rejected, { hours: { [SELLER.id]: 8 }, note: "Poprawione wg grafiku" }, at(18));
    expect(resubmitted.report!.status).toBe("submitted");
    expect(resubmitted.report!.note).toBe("Poprawione wg grafiku");
    expect(resubmitted.report!.rejectReason).toBeNull();
    expect(resubmitted.report!.submittedAt).toBe(iso(at(18)));
    expect(resubmitted.report!.dueAt).toBe(reportDueAt(iso(at(18))));
    expect(resubmitted.report!.reviewedAt).toBeNull();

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

/* ------------------------------ płace: stawki ról, premie, dodatki, kary ------------------------------ */

describe("płace: stawki ról, nadgodziny z mnożnikiem, premie/dodatki/kary", () => {
  it("wyliczenie: godziny × stawka + nadgodziny × stawka × mnożnik + premie netto", () => {
    expect(payForHours(8, 2850, 0)).toEqual({ base: 22800, bonuses: 0, total: 22800 });
    expect(payForHours(7.5, 3000, 5000)).toEqual({ base: 22500, bonuses: 5000, total: 27500 });
    expect(payForHours(0, 3000, 1000)).toEqual({ base: 0, bonuses: 1000, total: 1000 });
    expect(payForHours(-2, 3000, -50)).toEqual({ base: 0, bonuses: -50, total: 0 });

    // 8 h zwykłych × 30 zł = 240 zł; 2 h nadgodzin × 30 zł × 1,5 = 90 zł; premie netto 50 zł
    expect(payForWork({ regularHours: 8, overtimeHours: 2, hourlyRate: 3000, multiplierPercent: 150, bonusesNet: 5000 })).toEqual({
      regularPay: 24000,
      overtimePay: 9000,
      bonuses: 5000,
      total: 38000,
    });
    // inny mnożnik (2,0)
    expect(payForWork({ regularHours: 4, overtimeHours: 2, hourlyRate: 4000, multiplierPercent: 200, bonusesNet: 0 })).toEqual({
      regularPay: 16000,
      overtimePay: 16000,
      bonuses: 0,
      total: 32000,
    });
    // kary zmniejszają wypłatę (bonusesNet ujemne)
    expect(payForWork({ regularHours: 5, overtimeHours: 0, hourlyRate: 3000, multiplierPercent: 150, bonusesNet: -2000 })).toEqual({
      regularPay: 15000,
      overtimePay: 0,
      bonuses: -2000,
      total: 13000,
    });
    // wypłata nigdy poniżej 0
    expect(payForWork({ regularHours: 0, overtimeHours: 0, hourlyRate: 3000, multiplierPercent: 150, bonusesNet: -5000 }).total).toBe(0);
  });

  it("premie, dodatki i kary: suma netto (kary odejmowane)", () => {
    const bonuses = [
      { staffId: SELLER.id, amount: 5000, kind: "bonus" as const },
      { staffId: SELLER.id, amount: 2500, kind: "allowance" as const },
      { staffId: SELLER.id, amount: 1000, kind: "penalty" as const },
      { staffId: SELLER2.id, amount: 9000, kind: "bonus" as const },
    ];
    expect(bonusesTotalFor(bonuses, SELLER.id)).toBe(6500);
    expect(bonusesTotalFor(bonuses, SELLER2.id)).toBe(9000);
    expect(bonusesTotalFor(bonuses, MANAGER.id)).toBe(0);
  });

  it("stawka zależy od roli: jedna dla wszystkich kasjerów, jedna dla wszystkich menedżerów; właściciel nie ma płacy", () => {
    expect(roleRateFor(RATES_SETTINGS, "seller")).toBe(3000);
    expect(roleRateFor(RATES_SETTINGS, "seller")).toBe(roleRateFor(RATES_SETTINGS, "seller"));
    expect(roleRateFor(RATES_SETTINGS, "manager")).toBe(4000);
    expect(roleRateFor(RATES_SETTINGS, "owner")).toBe(0);
    expect(roleRateFor(RATES_SETTINGS, "viewer")).toBe(0);
  });

  it("właściciel ustala stawki ról (kasjer, menedżer); inni nie mogą", async () => {
    const { backend } = fakeBackend();
    for (const actor of [MANAGER, SELLER, VIEWER]) {
      await expect(setRoleRateForOwner(actor, backend, STORE, "seller", 3000)).rejects.toThrow(PAY_EDIT_MESSAGE);
      await expect(saveWorkSettingsForOwner(actor, backend, STORE, DEFAULT_WORK_SETTINGS)).rejects.toThrow(PAY_EDIT_MESSAGE);
    }
    await expect(setRoleRateForOwner(OWNER, backend, STORE, "seller", -10)).rejects.toThrow(/poprawną stawkę/);
    await expect(setRoleRateForOwner(OWNER, backend, STORE, "owner" as unknown as "seller", 5000)).rejects.toThrow(/tylko dla kasjera albo menedżera/);

    let ws = await setRoleRateForOwner(OWNER, backend, STORE, "seller", 2850);
    expect(ws.roleRates).toEqual({ seller: 2850, manager: 0 });
    // edycja stawki kasjera nie zmienia stawki menedżera
    ws = await setRoleRateForOwner(OWNER, backend, STORE, "seller", 3000);
    expect(ws.roleRates.seller).toBe(3000);
    ws = await setRoleRateForOwner(OWNER, backend, STORE, "manager", 4000);
    expect(ws.roleRates).toEqual({ seller: 3000, manager: 4000 });
    // zapis stawki nie kasuje pozostałych ustawień pracy
    expect(ws.dailyMaxMinutes).toBe(DEFAULT_WORK_SETTINGS.dailyMaxMinutes);
    expect(await loadWorkSettings(backend, STORE)).toMatchObject({ roleRates: { seller: 3000, manager: 4000 } });
    // stawka roli obowiązuje wszystkich z rolą
    expect(roleRateFor(ws, "seller")).toBe(3000);
    expect(roleRateFor(ws, "seller")).toBe(3000);
  });

  it("właściciel dodaje i usuwa premie, dodatki i kary; właściciela nie ma na listach; inni nie mogą", async () => {
    const { backend, payBonuses } = fakeBackend();
    for (const actor of [MANAGER, SELLER, VIEWER]) {
      await expect(addPayBonusForOwner(actor, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia", amount: 5000, kind: "bonus" })).rejects.toThrow(PAY_EDIT_MESSAGE);
    }
    await expect(addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "X", amount: 5000, kind: "bonus" })).rejects.toThrow(/nazwę/);
    await expect(addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia", amount: 0, kind: "bonus" })).rejects.toThrow(/kwotę/);
    // właściciel nie ma płacy
    await expect(addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: OWNER.id, name: "Premia właściciela", amount: 5000, kind: "bonus" })).rejects.toThrow(OWNER_NO_PAY_MESSAGE);
    await expect(addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: VIEWER.id, name: "Premia podglądu", amount: 5000, kind: "bonus" })).rejects.toThrow(OWNER_NO_PAY_MESSAGE);

    const b1 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia za sprzedaż", amount: 5000, kind: "bonus" }, at(11));
    const b2 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Dodatek nocny", amount: 2500, kind: "allowance" }, at(11));
    const b3 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Kara za zły raport", amount: 1000, kind: "penalty" }, at(11));
    const b4 = await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: MANAGER.id, name: "Premia menedżera", amount: 10000, kind: "bonus" }, at(11));
    expect(payBonuses.size).toBe(4);
    expect(b1.kind).toBe("bonus");
    expect(b2.kind).toBe("allowance");
    expect(b3.kind).toBe("penalty");
    expect(bonusesTotalFor(await backend.listPayBonuses(STORE), SELLER.id)).toBe(6500);

    await expect(deletePayBonusForOwner(MANAGER, backend, b2.id)).rejects.toThrow(PAY_EDIT_MESSAGE);
    await deletePayBonusForOwner(OWNER, backend, b2.id);
    expect(payBonuses.has(b2.id)).toBe(false);
    expect(bonusesTotalFor(await backend.listPayBonuses(STORE), SELLER.id)).toBe(4000);
    expect([b1.id, b3.id, b4.id].every((id) => payBonuses.has(id))).toBe(true);
  });

  it("menedżer widzi tylko sumy premii i kar (bez opisów i kwot pozycji), nie widzi premii innych menedżerów ani właściciela", async () => {
    const { backend } = fakeBackend();
    await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Premia za sprzedaż", amount: 5000, kind: "bonus" });
    await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER.id, name: "Kara za spóźnienie", amount: 1200, kind: "penalty" });
    await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: SELLER2.id, name: "Dodatek", amount: 3000, kind: "allowance" });
    await addPayBonusForOwner(OWNER, backend, { storeId: STORE, staffId: MANAGER.id, name: "Premia menedżera", amount: 10000, kind: "bonus" });

    const ownerView = await loadPayBonusesView(OWNER, backend, STORE, ALL_STAFF);
    expect(ownerView.detailed).toHaveLength(4);
    expect(ownerView.totals[SELLER.id]).toBe(3800);
    expect(ownerView.totals[SELLER2.id]).toBe(3000);
    expect(ownerView.totals[MANAGER.id]).toBe(10000);

    const managerView = await loadPayBonusesView(MANAGER, backend, STORE, ALL_STAFF);
    expect(managerView.detailed).toBeNull(); // brak opisów i kwot pozycji
    expect(managerView.totals[SELLER.id]).toBe(3800);
    expect(managerView.totals[SELLER2.id]).toBe(3000);
    expect(managerView.totals[MANAGER.id]).toBe(10000);
    expect(managerView.totals[MANAGER2.id]).toBeUndefined();
    expect(managerView.totals[OWNER.id]).toBeUndefined();

    const sellerView = await loadPayBonusesView(SELLER, backend, STORE, ALL_STAFF);
    expect(sellerView.detailed).toBeNull();
    expect(sellerView.totals).toEqual({});

    const viewerView = await loadPayBonusesView(VIEWER, backend, STORE, ALL_STAFF);
    expect(viewerView.detailed).toBeNull();
    expect(viewerView.totals).toEqual({});
  });

  it("rozliczenie okresu bierze tylko raporty oddane i zatwierdzone z danego okresu, z nadgodzinami i premiami netto", () => {
    const from = periodBounds(2026, 12);
    expect(Date.parse(from.fromIso)).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).getTime());
    expect(Date.parse(from.toIso)).toBe(new Date(2027, 0, 1, 0, 0, 0, 0).getTime());

    const mk = (
      id: string,
      closedAt: Date,
      status: "draft" | "submitted" | "approved" | "rejected",
      regularHours: number,
      overtimeHours: number,
      staffId = SELLER.id,
    ) =>
      ({
        id,
        closedAt: closedAt.toISOString(),
        report: { status, staff: [{ staffId, hours: regularHours + overtimeHours, regularHours, overtimeHours }] },
      }) as unknown as Pick<Shift, "closedAt" | "report">;

    const shifts = [
      mk("a", at(16, 0, 2), "approved", 8, 0),
      mk("b", at(16, 0, 10), "submitted", 7.5, 1.5),
      mk("c", at(16, 0, 11), "draft", 8, 0),
      mk("d", at(16, 0, 12), "rejected", 8, 0),
      mk("e", new Date(2026, 10, 30, 16), "approved", 8, 0), // listopad
      mk("f", new Date(2027, 0, 1, 10), "approved", 8, 0), // styczeń
      mk("g", at(16, 0, 15), "approved", 8, 2, MANAGER.id), // inny pracownik
    ];
    const calc = calcPeriodPay({
      staffId: SELLER.id,
      hourlyRate: 3000,
      overtimeMultiplierPercent: 150,
      bonusesNet: 5000,
      shifts,
      ...from,
    });
    // 15,5 h zwykłych × 30 zł = 465 zł; 1,5 h nadgodzin × 30 zł × 1,5 = 67,50 zł; premie 50 zł
    expect(calc).toEqual({
      shifts: 2,
      regularHours: 15.5,
      overtimeHours: 1.5,
      hours: 17,
      regularPay: 46500,
      overtimePay: 6750,
      base: 53250,
      bonuses: 5000,
      total: 58250,
    });

    // menedżer: inna stawka roli (40 zł/h), 2 h nadgodzin
    const mcalc = calcPeriodPay({
      staffId: MANAGER.id,
      hourlyRate: 4000,
      overtimeMultiplierPercent: 150,
      bonusesNet: 0,
      shifts,
      ...from,
    });
    expect(mcalc).toMatchObject({ regularHours: 8, overtimeHours: 2, regularPay: 32000, overtimePay: 12000, total: 44000 });
  });

  it("okresy wypłat: od początku, bieżący miesiąc, poprzedni miesiąc, tydzień, dzień i zakres dat", () => {
    const now = at(12); // środa 30.12.2026 12:00
    const eq = (isoStr: string, d: Date) => expect(Date.parse(isoStr)).toBe(d.getTime());

    const all = payPeriodBounds("all", now);
    expect(Date.parse(all.fromIso)).toBeLessThanOrEqual(at(0, 0, 1).getTime());
    expect(Date.parse(all.toIso)).toBeGreaterThan(at(0).getTime());

    const cur = payPeriodBounds("currentMonth", now);
    eq(cur.fromIso, new Date(2026, 11, 1, 0, 0, 0, 0));
    eq(cur.toIso, new Date(2027, 0, 1, 0, 0, 0, 0));

    const prev = payPeriodBounds("prevMonth", now);
    eq(prev.fromIso, new Date(2026, 10, 1, 0, 0, 0, 0));
    eq(prev.toIso, new Date(2026, 11, 1, 0, 0, 0, 0));
    const jan = payPeriodBounds("prevMonth", new Date(2027, 0, 15, 10, 0, 0));
    eq(jan.fromIso, new Date(2026, 11, 1, 0, 0, 0, 0));
    eq(jan.toIso, new Date(2027, 0, 1, 0, 0, 0, 0));

    const week = payPeriodBounds("week", now); // pon. 28.12 – pon. 4.01
    eq(week.fromIso, new Date(2026, 11, 28, 0, 0, 0, 0));
    eq(week.toIso, new Date(2027, 0, 4, 0, 0, 0, 0));

    const day = payPeriodBounds("day", now);
    eq(day.fromIso, new Date(2026, 11, 30, 0, 0, 0, 0));
    eq(day.toIso, new Date(2026, 11, 31, 0, 0, 0, 0));

    const range = payPeriodBounds("range", now, { from: "2026-12-10", to: "2026-12-12" });
    eq(range.fromIso, new Date(2026, 11, 10, 0, 0, 0, 0));
    eq(range.toIso, new Date(2026, 11, 13, 0, 0, 0, 0)); // „do” włącznie
    // zakres odwrócony działa tak samo (od–do)
    const rev = payPeriodBounds("range", now, { from: "2026-12-12", to: "2026-12-10" });
    eq(rev.fromIso, new Date(2026, 11, 10, 0, 0, 0, 0));
    eq(rev.toIso, new Date(2026, 11, 13, 0, 0, 0, 0));
  });

  it("dayKeyOf i podział pracy na dni w czasie lokalnym", () => {
    expect(dayKeyOf(at(0, 0).getTime())).toBe("2026-12-30");
    expect(dayKeyOf(iso(at(23, 59)))).toBe("2026-12-30");
    expect(entryWorkByDay(entry({ segments: [{ start: iso(at(23)), end: iso(at(1, 0, 31)) }] }), at(1, 0, 31).getTime())).toEqual({
      "2026-12-30": 3_600_000,
      "2026-12-31": 3_600_000,
    });
  });
});

/* ------------------------------ uprawnienia ról ------------------------------ */

describe("uprawnienia ról: zmiana, raporty, płace i wypłaty", () => {
  it("kto pracuje, kto zarządza zmianą, kto zatwierdza raport", () => {
    expect(canOperateWork(OWNER)).toBe(true);
    expect(canOperateWork(MANAGER)).toBe(true);
    expect(canOperateWork(SELLER)).toBe(true);
    expect(canOperateWork(VIEWER)).toBe(false);

    // czas pracy zapisują tylko menedżer i sprzedawca (właściciel nie ma płacy)
    expect(canTrackWork(OWNER)).toBe(false);
    expect(canTrackWork(MANAGER)).toBe(true);
    expect(canTrackWork(SELLER)).toBe(true);
    expect(canTrackWork(VIEWER)).toBe(false);

    expect(canManageShift(OWNER)).toBe(true);
    expect(canManageShift(MANAGER)).toBe(true);
    expect(canManageShift(SELLER)).toBe(false);
    expect(canManageShift(VIEWER)).toBe(false);

    expect(canReviewShiftReport(OWNER)).toBe(true);
    for (const s of [MANAGER, SELLER, VIEWER]) expect(canReviewShiftReport(s)).toBe(false);

    expect(canEditPay(OWNER)).toBe(true);
    for (const s of [MANAGER, SELLER, VIEWER]) expect(canEditPay(s)).toBe(false);

    expect(canManageOvertime(OWNER)).toBe(true);
    expect(canManageOvertime(MANAGER)).toBe(true);
    expect(canManageOvertime(SELLER)).toBe(false);
    expect(canManageOvertime(VIEWER)).toBe(false);

    expect(canViewReports(OWNER)).toBe(true);
    expect(canViewReports(MANAGER)).toBe(true);
    expect(canViewReports(SELLER)).toBe(false);
    expect(canViewReports(VIEWER)).toBe(false);
  });

  it("zakładki „Płace” i „Wypłaty”: Płace tylko właściciel i menedżer, Wypłaty tylko właściciel i menedżer, sprzedawca bez Płac", () => {
    expect(canOpenPlace(OWNER)).toBe(true);
    expect(canOpenPlace(MANAGER)).toBe(true);
    expect(canOpenPlace(SELLER)).toBe(false);
    expect(canOpenPlace(VIEWER)).toBe(false);

    expect(canOpenPayouts(OWNER)).toBe(true);
    expect(canOpenPayouts(MANAGER)).toBe(true);
    expect(canOpenPayouts(SELLER)).toBe(false);
    expect(canOpenPayouts(VIEWER)).toBe(false);

    const ids = (role: Staff["role"]) => tabsForRole(role).map((t) => t.id);
    for (const role of ["owner", "manager"] as const) {
      expect(ids(role)).toContain("zmiana");
      expect(ids(role)).toContain("place");
      expect(ids(role)).toContain("wyplaty");
    }
    expect(ids("seller")).toContain("zmiana");
    expect(ids("seller")).not.toContain("place");
    expect(ids("seller")).not.toContain("wyplaty");
    expect(ids("viewer")).not.toContain("zmiana");
    expect(ids("viewer")).not.toContain("place");
    expect(ids("viewer")).not.toContain("wyplaty");
    // reszta zakładek bez zmian
    expect(ids("owner")).toEqual(expect.arrayContaining(["sprzedaz", "zwroty", "produkty", "promocje", "auto", "kupony", "klienci", "pracownicy", "raporty", "karty", "historia", "ustawienia"]));
    expect(ids("manager")).toEqual(expect.arrayContaining(["sprzedaz", "zwroty", "produkty", "promocje", "auto", "kupony", "klienci", "historia"]));
    expect(ids("seller")).toEqual(expect.arrayContaining(["sprzedaz", "historia"]));
    expect(ids("viewer")).toEqual(["raporty"]);
  });

  it("stawki ról: menedżer widzi stawki kasjerów i menedżerów, nie właściciela i podglądu; listę premii widzi tylko właściciel", () => {
    expect(canViewRoleRate(OWNER, "seller")).toBe(true);
    expect(canViewRoleRate(OWNER, "manager")).toBe(true);
    expect(canViewRoleRate(MANAGER, "seller")).toBe(true);
    expect(canViewRoleRate(MANAGER, "manager")).toBe(true);
    expect(canViewRoleRate(MANAGER, "owner")).toBe(false);
    expect(canViewRoleRate(MANAGER, "viewer")).toBe(false);
    expect(canViewRoleRate(SELLER, "seller")).toBe(true);
    expect(canViewRoleRate(SELLER, "manager")).toBe(false);
    expect(canViewRoleRate(VIEWER, "seller")).toBe(false);

    expect(canViewBonusList(OWNER)).toBe(true);
    for (const s of [MANAGER, SELLER, VIEWER]) expect(canViewBonusList(s)).toBe(false);
  });

  it("kto widzi czyj wiersz płac i wypłat", () => {
    for (const t of ALL_STAFF) expect(canViewPayRow(OWNER, t)).toBe(true);
    expect(canViewPayRow(MANAGER, SELLER)).toBe(true);
    expect(canViewPayRow(MANAGER, SELLER2)).toBe(true);
    expect(canViewPayRow(MANAGER, MANAGER)).toBe(true);
    expect(canViewPayRow(MANAGER, MANAGER2)).toBe(false);
    expect(canViewPayRow(MANAGER, OWNER)).toBe(false);
    expect(canViewPayRow(MANAGER, VIEWER)).toBe(false);
    expect(canViewPayRow(SELLER, SELLER)).toBe(true);
    for (const t of [OWNER, MANAGER, MANAGER2, SELLER2, VIEWER]) expect(canViewPayRow(SELLER, t)).toBe(false);
    for (const t of ALL_STAFF) expect(canViewPayRow(VIEWER, t)).toBe(false);
    expect(canViewPayRow(null, SELLER)).toBe(false);
    expect(canViewPayRow(MANAGER, null)).toBe(false);
  });

  it("strażnicy działają też w warstwie danych (akcje), nie tylko w UI", async () => {
    const { backend } = fakeBackend({ settings: { [WORK_SETTINGS_KEY]: RATES_SETTINGS } });
    await expect(startWorkFor(VIEWER, backend, STORE, at(8))).rejects.toThrow(WORK_OPERATE_MESSAGE);
    await expect(openShiftFor(VIEWER, backend, STORE, at(8))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    await expect(openShiftFor(MANAGER, backend, STORE, at(8))).resolves.toBeTruthy();

    await startWorkFor(SELLER, backend, STORE, at(8));
    await endWorkFor(SELLER, backend, STORE, at(16));
    await expect(endWorkFor(SELLER, backend, STORE, at(16, 5))).rejects.toThrow(/nie jest rozpoczęta/);
    await expect(startBreakFor(SELLER, backend, STORE, at(16, 10))).rejects.toThrow(/zakończona/);
    await expect(closeShiftFor(SELLER, backend, STORE, at(16))).rejects.toThrow(WORK_MANAGE_MESSAGE);
    await expect(saveWorkSettingsForOwner(SELLER, backend, STORE, DEFAULT_WORK_SETTINGS)).rejects.toThrow(PAY_EDIT_MESSAGE);
    await expect(setRoleRateForOwner(SELLER, backend, STORE, "seller", 5000)).rejects.toThrow(PAY_EDIT_MESSAGE);
    await expect(addOvertimeGrantFor(SELLER, backend, STORE, { staffId: SELLER.id, minutes: 30 })).rejects.toThrow(OVERTIME_MANAGE_MESSAGE);

    const closed = await closeShiftFor(OWNER, backend, STORE, at(16));
    const submitted = await submitReportFor(OWNER, backend, closed, {}, at(16, 5));
    await expect(reviewReportFor(MANAGER, backend, submitted, "approved", "", at(16, 10))).rejects.toThrow(WORK_REVIEW_MESSAGE);
    await expect(reviewReportFor(OWNER, backend, submitted, "approved", "", at(16, 10))).resolves.toBeTruthy();
    await expect(setRoleRateForOwner(OWNER, backend, STORE, "manager", 4500)).resolves.toMatchObject({ roleRates: { seller: 3000, manager: 4500 } });
  });
});
