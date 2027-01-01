"use client";

import { useMemo, useRef, useState } from "react";
import { Alert, Btn } from "@/components/ui";
import { PromotionsPanel } from "@/components/pos/panels/PromotionsPanel";
import { AutoPromocjePanel } from "@/components/pos/panels/AutoPromocjePanel";
import { KuponyPanel } from "@/components/pos/panels/KuponyPanel";
import type { Backend } from "@/lib/backend";
import type { PosCtx } from "@/components/pos/ctx";
import type { Category, Coupon, Customer, Discount, Product, Promotion, Staff, Store } from "@/lib/types";
import { pinRequest } from "./request";

type Shop = { id: string; name: string; address: string; paper_width: number };
type Tab = "promocje" | "auto" | "kupony";

/**
 * Administracja promocjami, automatami i kuponami w trybie jednego PIN.
 * Wykorzystuje istniejące panele POS; każde polecenie zapisu idzie przez wąskie API serwera,
 * które sprawdza rolę, sklep, reguły, blokadę sklepu i oczekujące rozliczenie bankowe.
 */
export default function PromotionsAdminPanel({ shop, role }: { shop: Shop; role: "owner" | "manager" }) {
  const [tab, setTab] = useState<Tab>("promocje");
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const settings = useRef<Record<string, unknown>>({});

  async function load() {
    setError("");
    try {
      const [catalog, promo, loyalty] = await Promise.all([
        pinRequest<{ products: Product[]; categories: Category[]; discounts: Discount[] }>("catalog", { action: "list" }),
        pinRequest<{ promotions: Promotion[]; coupons: Coupon[]; settings: Record<string, unknown> }>("promotions", { action: "list" }),
        pinRequest<{ customers: Customer[] }>("sale", { action: "customers-list" }),
      ]);
      setProducts(catalog.products);
      setCategories(catalog.categories);
      setDiscounts(catalog.discounts);
      setPromotions(promo.promotions);
      setCoupons(promo.coupons);
      settings.current = promo.settings ?? {};
      setCustomers(loyalty.customers);
      setLoaded(true);
      setMessage("Wczytano promocje, automat i kupony sklepu.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wczytać promocji.");
    }
  }

  const backend = useMemo(() => {
    const call = async (body: object) => {
      setError("");
      await pinRequest("promotions", body);
    };
    return {
      async getSetting(_storeId: string, key: string) {
        return settings.current[key] ?? null;
      },
      async saveSetting(_storeId: string, key: string, value: unknown) {
        const result = await pinRequest<{ value: unknown }>("promotions", { action: "setting-save", key, value });
        settings.current[key] = result.value;
      },
      async savePromotion(promotion: Promotion) {
        await call({ action: "promotion-save", promotion });
      },
      async deletePromotion(id: string) {
        await call({ action: "promotion-delete", id });
      },
      async saveCoupon(coupon: Coupon) {
        await call({ action: "coupon-save", coupon });
      },
      async saveCoupons(list: Coupon[]) {
        await call({ action: "coupons-save", coupons: list });
      },
      async deleteCoupon(id: string) {
        await call({ action: "coupon-delete", id });
      },
    } as unknown as Backend;
  }, []);

  const store: Store = {
    id: shop.id,
    name: shop.name,
    address: shop.address,
    paperWidth: shop.paper_width === 80 ? 80 : 58,
    login: "",
    passwordHash: "",
    blocked: false,
    createdAt: "",
    pointsPercent: 0,
    receiptCounter: 0,
  };
  const pos: PosCtx = {
    backend,
    store,
    setStore: () => {},
    staff: { role } as unknown as Staff,
    staffList: [],
    setStaffList: () => {},
    categories,
    setCategories,
    products,
    setProducts,
    discounts,
    setDiscounts,
    promotions,
    setPromotions,
    customers,
    setCustomers,
    coupons,
    setCoupons,
    receipts: [],
    setReceipts: () => {},
    refunds: [],
    setRefunds: () => {},
    toast: (msg: string) => setMessage(msg),
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "promocje", label: "Promocje" },
    { id: "auto", label: "Auto promocje" },
    { id: "kupony", label: "Kupony" },
  ];

  return (
    <details className="space-y-3 rounded-xl border p-4">
      <summary className="cursor-pointer font-bold">Promocje i kupony</summary>
      <p className="text-sm text-slate-600">
        Zarządzanie promocjami, automatami i kuponami zapisuje serwer. {role === "owner" ? "Masz pełne uprawnienia właściciela." : "Jako menedżer możesz zmieniać promocje ręczne podczas pracy; kupony i automaty są tylko do podglądu."}
      </p>
      <Btn variant="secondary" onClick={() => void load()}>
        Wczytaj promocje i kupony
      </Btn>
      {message && <p role="status" className="text-sm font-semibold text-emerald-800">{message}</p>}
      {error && <Alert tone="error">{error}</Alert>}
      {loaded && (
        <>
          <div className="flex flex-wrap gap-2">
            {tabs.map((t) => (
              <Btn key={t.id} size="sm" variant={tab === t.id ? "primary" : "secondary"} onClick={() => setTab(t.id)}>
                {t.label}
              </Btn>
            ))}
          </div>
          {tab === "promocje" && <PromotionsPanel pos={pos} />}
          {tab === "auto" && <AutoPromocjePanel pos={pos} />}
          {tab === "kupony" && <KuponyPanel pos={pos} />}
        </>
      )}
    </details>
  );
}
