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
import { tabsForRole, type PosCtx, type PosTab } from "./ctx";
import { AutoPromocjePanel } from "./panels/AutoPromocjePanel";
import { CardsPanel } from "./panels/CardsPanel";
import { CustomersPanel } from "./panels/CustomersPanel";
import { HistoryPanel } from "./panels/HistoryPanel";
import { KuponyPanel } from "./panels/KuponyPanel";
import { ProductsPanel } from "./panels/ProductsPanel";
import { PromotionsPanel } from "./panels/PromotionsPanel";
import { ReportsPanel } from "./panels/ReportsPanel";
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
        {tab === "sprzedaz" ? <SaleTab pos={ctx} /> : null}
        {tab !== "sprzedaz" ? (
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
