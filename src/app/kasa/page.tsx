"use client";

import { endOperatorSession } from "@/lib/bank-integration";

// Strona kasy: brama sklepu (sesja), logowanie PIN-em i główny panel kasy.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogOut } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { PinLogin } from "@/components/PinLogin";
import { PosApp } from "@/components/pos/PosApp";
import type { PosCtx, PosTab } from "@/components/pos/ctx";
import { Btn, Spinner } from "@/components/ui";
import { runAutomationForStore } from "@/lib/automation-run";
import { getBackend, type Backend } from "@/lib/backend";
import { staffSession, storeSession } from "@/lib/session";
import type { Category, Coupon, Customer, Discount, Product, Promotion, Receipt, Refund, Staff, Store } from "@/lib/types";

interface Bundle {
  store: Store;
  staffList: Staff[];
  categories: Category[];
  products: Product[];
  discounts: Discount[];
  promotions: Promotion[];
  customers: Customer[];
  coupons: Coupon[];
  receipts: Receipt[];
  refunds: Refund[];
}

const VALID_TABS: PosTab[] = ["sprzedaz", "historia", "zwroty", "produkty", "promocje", "auto", "kupony", "klienci", "pracownicy", "zmiana", "place", "wyplaty", "raporty", "karty", "podatki", "ustawienia"];

function LegacyKasaPage() {
  const router = useRouter();
  const [backend, setBackend] = useState<Backend | null>(null);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [currentStaff, setCurrentStaff] = useState<Staff | null>(null);
  const [phase, setPhase] = useState<"loading" | "pin" | "ready">("loading");
  const [initialTab, setInitialTab] = useState<PosTab | null>(null);
  const [fatal, setFatal] = useState("");

  const [restLoaded, setRestLoaded] = useState(false);

  const loadRest = useCallback(async (b: Backend, store: Store) => {
    try {
      await runAutomationForStore(b, store.id);
    } catch {
      // automat spróbuje ponownie przy następnym otwarciu kasy albo z harmonogramu
    }
    const [categories, products, discounts, promotions, customers, coupons, receipts, refunds] = await Promise.all([
      b.listCategories(store.id),
      b.listProducts(store.id),
      b.listDiscounts(store.id),
      b.listPromotions(store.id),
      b.listCustomers(store.id),
      b.listCoupons(store.id),
      b.listReceipts(store.id),
      b.listRefunds(store.id),
    ]);
    return { categories, products, discounts, promotions, customers, coupons, receipts, refunds };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const b = await getBackend();
        if (cancelled) return;
        setBackend(b);
        const sid = storeSession.get();
        if (!sid) {
          router.replace("/sklep");
          return;
        }
        const store = await b.getStore(sid);
        if (cancelled) return;
        if (!store || store.blocked) {
          storeSession.clear();
          router.replace("/sklep");
          return;
        }
        const tab = new URLSearchParams(window.location.search).get("tab") as PosTab | null;
        if (tab && VALID_TABS.includes(tab)) setInitialTab(tab);

        // Przed logowaniem pobieramy tylko sklep i publiczną listę pracowników (bez PIN-ów i kodów kart).
        const staffList = await b.listStaffPublic(store.id);
        if (cancelled) return;

        // Pozostałe tabele wymagają sesji PIN. Próbujemy je wczytać tylko jeśli sesja PIN jest aktywna.
        let rest: Awaited<ReturnType<typeof loadRest>> | null = null;
        try {
          rest = await loadRest(b, store);
        } catch {
          rest = null;
        }
        if (cancelled) return;

        const data: Bundle = {
          store,
          staffList,
          categories: rest?.categories ?? [],
          products: rest?.products ?? [],
          discounts: rest?.discounts ?? [],
          promotions: rest?.promotions ?? [],
          customers: rest?.customers ?? [],
          coupons: rest?.coupons ?? [],
          receipts: rest?.receipts ?? [],
          refunds: rest?.refunds ?? [],
        };
        setBundle(data);

        const didLoadRest = rest !== null;
        setRestLoaded(didLoadRest);

        const staffId = staffSession.get(store.id);
        const staff = didLoadRest ? (data.staffList.find((s) => s.id === staffId) ?? null) : null;
        setCurrentStaff(staff);
        setPhase(staff ? "ready" : "pin");
      } catch (e) {
        if (!cancelled) setFatal(e instanceof Error ? e.message : "Nie udało się wczytać danych kasy.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadRest, router]);

  const closeBankSession = async () => {
    try {
      await endOperatorSession();
      return true;
    } catch {
      window.alert("Nie udało się wylogować operatora BankSawrk. Spróbuj ponownie.");
      return false;
    }
  };
  const exitStore = async () => {
    if (!(await closeBankSession())) return;
    storeSession.clear();
    router.push("/sklep");
  };

  if (fatal) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <div className="max-w-md rounded-3xl bg-white p-8 text-center shadow-xl">
          <div className="mb-2 text-lg font-extrabold text-rose-700">Problem z wczytaniem kasy</div>
          <p className="mb-4 text-sm text-slate-600">{fatal}</p>
          <Btn onClick={() => window.location.reload()}>Spróbuj ponownie</Btn>
        </div>
      </main>
    );
  }

  if (!bundle || phase === "loading") {
    return (
      <main className="grid min-h-dvh place-items-center">
        <div className="flex items-center gap-3 text-slate-500">
          <Spinner className="h-6 w-6" /> Wczytywanie kasy…
        </div>
      </main>
    );
  }

  if (phase === "pin" || !currentStaff) {
    return (
      <main className="flex min-h-dvh flex-col bg-gradient-to-b from-emerald-50 via-slate-50 to-white">
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4">
          <Link href="/" className="rounded-xl px-2 py-1 hover:bg-white/70">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-slate-500 sm:block">
              Sklep: <b className="text-slate-700">{bundle.store.name}</b>
            </span>
            <Btn variant="secondary" size="sm" onClick={exitStore}>
              <LogOut className="h-4 w-4" /> Wyloguj sklep
            </Btn>
          </div>
        </header>
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-5 pb-8">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">Kto pracuje na kasie?</h1>
            <p className="text-slate-500">Wybierz swoją kartę i wpisz PIN.</p>
          </div>
          <PinLogin
            store={bundle.store}
            staff={bundle.staffList}
            onSuccess={async (s) => {
              staffSession.set(bundle.store.id, s);
              if (!restLoaded) {
                // Dajemy przeglądarce chwilę na zapis cookie sesji PIN.
                await new Promise((r) => setTimeout(r, 100));
                let rest = null as Awaited<ReturnType<typeof loadRest>> | null;
                try {
                  rest = await loadRest(backend!, bundle.store);
                } catch {
                  // Ponowienie po krótkiej chwili – cookie może nie być jeszcze zapisane.
                  await new Promise((r) => setTimeout(r, 300));
                  try {
                    rest = await loadRest(backend!, bundle.store);
                  } catch (e) {
                    setFatal(e instanceof Error ? e.message : "Nie udało się wczytać danych kasy.");
                    return;
                  }
                }
                setBundle((prev) => (prev ? { ...prev, ...rest! } : prev));
                setRestLoaded(true);
              }
              setCurrentStaff(s);
              setPhase("ready");
            }}
            hint={backend?.mode === "local" ? "PIN-y demo: właściciel 0000, menedżer 1111, sprzedawca 2222, podgląd raportów 3333." : undefined}
          />
        </div>
      </main>
    );
  }

  const pos: PosCtx = {
    backend: backend!,
    store: bundle.store,
    setStore: (u) => setBundle((b) => (b ? { ...b, store: typeof u === "function" ? u(b.store) : u } : b)),
    staff: currentStaff,
    staffList: bundle.staffList,
    setStaffList: (u) => setBundle((b) => (b ? { ...b, staffList: typeof u === "function" ? u(b.staffList) : u } : b)),
    categories: bundle.categories,
    setCategories: (u) => setBundle((b) => (b ? { ...b, categories: typeof u === "function" ? u(b.categories) : u } : b)),
    products: bundle.products,
    setProducts: (u) => setBundle((b) => (b ? { ...b, products: typeof u === "function" ? u(b.products) : u } : b)),
    discounts: bundle.discounts,
    setDiscounts: (u) => setBundle((b) => (b ? { ...b, discounts: typeof u === "function" ? u(b.discounts) : u } : b)),
    promotions: bundle.promotions,
    setPromotions: (u) => setBundle((b) => (b ? { ...b, promotions: typeof u === "function" ? u(b.promotions) : u } : b)),
    customers: bundle.customers,
    setCustomers: (u) => setBundle((b) => (b ? { ...b, customers: typeof u === "function" ? u(b.customers) : u } : b)),
    coupons: bundle.coupons,
    setCoupons: (u) => setBundle((b) => (b ? { ...b, coupons: typeof u === "function" ? u(b.coupons) : u } : b)),
    receipts: bundle.receipts,
    setReceipts: (u) => setBundle((b) => (b ? { ...b, receipts: typeof u === "function" ? u(b.receipts) : u } : b)),
    refunds: bundle.refunds,
    setRefunds: (u) => setBundle((b) => (b ? { ...b, refunds: typeof u === "function" ? u(b.refunds) : u } : b)),
    toast: () => {},
  };

  return (
    <PosApp
      pos={pos}
      initialTab={initialTab}
      onSwitchStaff={async () => {
        if (!(await closeBankSession())) return;
        staffSession.clear(bundle.store.id);
        setCurrentStaff(null);
        setPhase("pin");
      }}
      onExitStore={exitStore}
    />
  );
}

export default function KasaPage() {
  return <LegacyKasaPage />;
}
