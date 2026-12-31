"use client";

// Powłoka kasy: pasek górny z zegarem, zakładki zależne od roli, komunikaty.
import {
  BarChart3,
  Banknote,
  Clock as ClockIcon,
  CreditCard,
  LogOut,
  Package,
  Percent,
  ReceiptText,
  RotateCcw,
  Settings,
  ShoppingCart,
  Sparkles,
  SwitchCamera,
  Ticket,
  Wallet,
  UserCog,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, cx } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/types";
import { normalizeWorkSettings, workGate, WORK_GATE_MESSAGES } from "@/lib/work";
import { loadOvertimeGrants, loadWorkSettings } from "@/lib/work-actions";
import type { OvertimeGrant, Shift, WorkSettings } from "@/lib/types";
import { tabsForRole, type PosCtx, type PosTab } from "./ctx";
import { AutoPromocjePanel } from "./panels/AutoPromocjePanel";
import { CardsPanel } from "./panels/CardsPanel";
import { CustomersPanel } from "./panels/CustomersPanel";
import { HistoryPanel } from "./panels/HistoryPanel";
import { KuponyPanel } from "./panels/KuponyPanel";
import { ProductsPanel } from "./panels/ProductsPanel";
import { PromotionsPanel } from "./panels/PromotionsPanel";
import { ReportsPanel } from "./panels/ReportsPanel";
import { PodatkiPanel } from "./panels/PodatkiPanel";
import { ReturnsPanel } from "./panels/ReturnsPanel";
import { SettingsPanel } from "./panels/SettingsPanel";
import { PlacePanel } from "./panels/PlacePanel";
import { StaffPanel } from "./panels/StaffPanel";
import { ZmianaPanel } from "./panels/ZmianaPanel";
import { WyplatyPanel } from "./panels/WyplatyPanel";
import { SaleTab } from "./SaleTab";

const TAB_ICON: Record<PosTab, typeof ShoppingCart> = {
  sprzedaz: ShoppingCart,
  historia: ReceiptText,
  zwroty: RotateCcw,
  produkty: Package,
  promocje: Percent,
  auto: Sparkles,
  kupony: Ticket,
  klienci: Users,
  pracownicy: UserCog,
  zmiana: ClockIcon,
  place: Wallet,
  wyplaty: Banknote,
  raporty: BarChart3,
  karty: CreditCard,
  podatki: ReceiptText,
  ustawienia: Settings,
};

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="hidden text-right leading-tight sm:block">
      <div className="text-xl font-extrabold tabular-nums text-slate-900">
        {p(now.getHours())}:{p(now.getMinutes())}
      </div>
      <div className="text-xs font-medium text-slate-500">
        {p(now.getDate())}.{p(now.getMonth() + 1)}.{now.getFullYear()}
      </div>
    </div>
  );
}

export function PosApp({ pos, initialTab, onSwitchStaff, onExitStore }: {
  pos: PosCtx;
  initialTab?: PosTab | null;
  onSwitchStaff: () => void;
  onExitStore: () => void;
}) {
  const { staff, store } = pos;
  const tabs = useMemo(() => tabsForRole(staff.role), [staff.role]);
  const [tab, setTab] = useState<PosTab>(() => {
    if (initialTab && tabs.some((t) => t.id === initialTab)) return initialTab;
    return tabs[0].id;
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2800);
  };

  useEffect(() => {
    if (!tabs.some((t) => t.id === tab)) setTab(tabs[0].id);
  }, [tabs, tab]);

  const ctx: PosCtx = { ...pos, toast };

  // Menedżer: cały panel zablokowany, dopóki nie pracuje na otwartej zmianie (Start pracy, bez przerwy).
  // Kasjer ma blokadę tylko kasy (w SaleTab). Właściciel zawsze może wszystko.
  const isManager = staff.role === "manager";
  const [panelShift, setPanelShift] = useState<Shift | null>(null);
  const [panelSettings, setPanelSettings] = useState<WorkSettings>(() => normalizeWorkSettings(null));
  const [panelGrants, setPanelGrants] = useState<OvertimeGrant[]>([]);
  const [panelNow, setPanelNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isManager) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [shifts, ws, gs] = await Promise.all([
          pos.backend.listShifts(store.id),
          loadWorkSettings(pos.backend, store.id),
          loadOvertimeGrants(pos.backend, store.id),
        ]);
        if (cancelled) return;
        const open = shifts.filter((s) => !s.closedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0] ?? null;
        setPanelShift(open);
        setPanelSettings(ws);
        setPanelGrants(gs);
        setPanelNow(Date.now());
      } catch {
        // błąd odczytu nie może zablokować panelu na stałe
      }
    };
    void load();
    const t = setInterval(() => void load(), 10000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [isManager, pos.backend, store.id]);
  const panelGate = useMemo(
    () => (isManager ? workGate(panelShift, staff, panelSettings, panelGrants, panelNow) : { ok: true }),
    [isManager, panelShift, staff, panelSettings, panelGrants, panelNow],
  );
  const panelBlocked = isManager && !panelGate.ok && tab !== "zmiana";
  const panelMessage =
    panelGate.reason === WORK_GATE_MESSAGES.noShift
      ? "Brak otwartej zmiany – poczekaj, aż właściciel otworzy zmianę."
      : panelGate.reason === WORK_GATE_MESSAGES.notStarted
        ? "Rozpocznij pracę, żeby korzystać z panelu."
        : panelGate.reason === WORK_GATE_MESSAGES.ended
          ? "Zakończyłeś pracę na tej zmianie – panel jest zablokowany do następnej zmiany."
          : panelGate.reason === WORK_GATE_MESSAGES.onBreak
            ? "Jesteś na przerwie – kliknij „Wracam”, żeby korzystać z panelu."
            : panelGate.reason === WORK_GATE_MESSAGES.dailyLimit
              ? "Osiągnięto dzienny limit godzin pracy – panel jest zablokowany."
              : "Panel jest zablokowany.";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-100">
      <header className="z-20 border-b border-slate-200 bg-white/95 px-3 pt-2.5 backdrop-blur sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
              <ShoppingCart className="h-5 w-5" strokeWidth={2.4} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-extrabold leading-tight text-slate-900 sm:text-lg">{store.name}</div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span className="truncate font-semibold text-slate-700">{staff.name}</span>
                <Badge
                  color={staff.role === "owner" ? "amber" : staff.role === "manager" ? "violet" : staff.role === "seller" ? "emerald" : "blue"}
                >
                  {ROLE_LABEL[staff.role]}
                </Badge>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Clock />
            <button
              onClick={onSwitchStaff}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-200"
            >
              <SwitchCamera className="h-4 w-4" /> <span className="hidden sm:inline">Zmień kasjera</span>
            </button>
            <button
              onClick={onExitStore}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
              title="Wyloguj sklep"
            >
              <LogOut className="h-4 w-4" /> <span className="hidden md:inline">Wyloguj</span>
            </button>
          </div>
        </div>

        <nav className="no-scrollbar -mb-px mt-2.5 flex gap-1 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = TAB_ICON[t.id];
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cx(
                  "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-t-xl border-b-[3px] px-3.5 text-sm font-bold transition sm:text-[15px]",
                  active
                    ? "border-emerald-600 bg-emerald-50/60 text-emerald-800"
                    : "border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800",
                )}
              >
                <Icon className="h-4 w-4" /> {t.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden p-3 sm:p-4">
        {panelBlocked ? (
          <div className="mx-auto grid w-full max-w-xl flex-1 place-items-center">
            <div className="w-full rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-xl shadow-amber-200/20">
              <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-amber-100 text-amber-700">
                <ClockIcon className="h-7 w-7" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">Panel zablokowany</div>
              <p className="mt-2 text-sm font-semibold text-amber-800">{panelMessage}</p>
              <p className="mt-1 text-sm text-slate-500">
                Menedżer korzysta z panelu (kasa, produkty, promocje, kupony, zwroty, wypłaty) tylko podczas pracy na otwartej zmianie.
              </p>
              <button
                onClick={() => setTab("zmiana")}
                className="mt-5 inline-flex h-12 cursor-pointer items-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700"
              >
                <ClockIcon className="h-4 w-4" /> Przejdź do zakładki „Zmiana”
              </button>
            </div>
          </div>
        ) : null}
        {!panelBlocked && tab === "sprzedaz" ? <SaleTab pos={ctx} /> : null}
        {!panelBlocked && tab !== "sprzedaz" ? (
          <div className="mx-auto min-h-0 w-full max-w-6xl flex-1 overflow-y-auto pb-6">
            {tab === "historia" ? <HistoryPanel pos={ctx} /> : null}
            {tab === "zwroty" ? <ReturnsPanel pos={ctx} /> : null}
            {tab === "produkty" ? <ProductsPanel pos={ctx} /> : null}
            {tab === "promocje" ? <PromotionsPanel pos={ctx} /> : null}
            {tab === "auto" ? <AutoPromocjePanel pos={ctx} /> : null}
            {tab === "kupony" ? <KuponyPanel pos={ctx} /> : null}
            {tab === "klienci" ? <CustomersPanel pos={ctx} /> : null}
            {tab === "pracownicy" ? <StaffPanel pos={ctx} /> : null}
            {tab === "zmiana" ? <ZmianaPanel pos={ctx} /> : null}
            {tab === "place" ? <PlacePanel pos={ctx} /> : null}
            {tab === "wyplaty" ? <WyplatyPanel pos={ctx} /> : null}
            {tab === "raporty" ? <ReportsPanel pos={ctx} /> : null}
            {tab === "karty" ? <CardsPanel pos={ctx} /> : null}
            {tab === "podatki" ? <PodatkiPanel pos={ctx} /> : null}
            {tab === "ustawienia" ? <SettingsPanel pos={ctx} /> : null}
          </div>
        ) : null}
      </main>

      {toastMsg ? (
        <div className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-2xl anim-slide">
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
}
