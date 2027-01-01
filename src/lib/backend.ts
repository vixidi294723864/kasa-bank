// Wspólny interfejs magazynu danych. Dwa warianty: lokalny (IndexedDB) i Supabase.
import type {
  AdminAccount,
  Category,
  Coupon,
  Customer,
  Discount,
  PayBonus,
  PayRate,
  Product,
  Promotion,
  Receipt,
  Refund,
  Shift,
  Staff,
  Store,
} from "./types";
import { DEMO_STORE } from "./seed";
import { hashSecret } from "./hash";
import { buildStore, seedStoreContent } from "./store-seed";

export interface StoreInput {
  name: string;
  address: string;
  login: string;
  password: string;
  pointsPercent: number;
  paperWidth: 58 | 80;
}

export interface Backend {
  mode: "local" | "supabase";
  /** Przygotowuje magazyn (dla trybu lokalnego: pierwsze uruchomienie). */
  ready(): Promise<void>;

  // Warstwa 0 – administrator systemu
  adminLogin(login: string, password: string): Promise<AdminAccount | null>;
  changeAdminPassword(oldPassword: string, newPassword: string): Promise<boolean>;
  listStores(): Promise<Store[]>;
  insertStore(store: Store): Promise<void>;
  updateStore(store: Store): Promise<void>;

  // Warstwa 1 – sklep
  storeLogin(login: string, password: string): Promise<{ ok: true; store: Store } | { ok: false; error: string }>;
  getStore(id: string): Promise<Store | null>;

  // Pracownicy
  listStaff(storeId: string): Promise<Staff[]>;
  listStaffPublic(storeId: string): Promise<Staff[]>;
  saveStaff(staff: Staff): Promise<void>;
  saveStaffBatch?(staff: Staff[]): Promise<void>;
  deleteStaff(id: string): Promise<void>;

  // Kategorie
  listCategories(storeId: string): Promise<Category[]>;
  saveCategory(category: Category): Promise<void>;
  saveCategories(list: Category[]): Promise<void>;
  deleteCategory(id: string): Promise<void>;

  // Produkty
  listProducts(storeId: string): Promise<Product[]>;
  saveProduct(product: Product): Promise<void>;
  saveProducts(list: Product[]): Promise<void>;
  deleteProduct(id: string): Promise<void>;

  // Rabaty sklepu (kategoria „Rabaty”)
  listDiscounts(storeId: string): Promise<Discount[]>;
  saveDiscount(discount: Discount): Promise<void>;
  saveDiscounts(list: Discount[]): Promise<void>;
  deleteDiscount(id: string): Promise<void>;

  // Promocje sklepu (zakładka „Promocje”)
  listPromotions(storeId: string): Promise<Promotion[]>;
  savePromotion(promotion: Promotion): Promise<void>;
  deletePromotion(id: string): Promise<void>;

  // Klienci programu lojalnościowego
  listCustomers(storeId: string): Promise<Customer[]>;
  saveCustomer(customer: Customer): Promise<void>;
  saveCustomers(list: Customer[]): Promise<void>;
  deleteCustomer(id: string): Promise<void>;

  // Kupony lojalnościowe
  listCoupons(storeId: string): Promise<Coupon[]>;
  saveCoupon(coupon: Coupon): Promise<void>;
  saveCoupons(list: Coupon[]): Promise<void>;
  deleteCoupon(id: string): Promise<void>;

  // Ustawienia sklepu (JSON): „auto_promo_settings”, „coupon_settings”, „work_settings”
  getSetting(storeId: string, key: string): Promise<unknown | null>;
  saveSetting(storeId: string, key: string, value: unknown): Promise<void>;

  // Zmiany i praca
  listShifts(storeId: string): Promise<Shift[]>;
  saveShift(shift: Shift): Promise<void>;

  // Płace: stawki i premie/dodatki
  listPayRates(storeId: string): Promise<PayRate[]>;
  savePayRate(rate: PayRate): Promise<void>;
  listPayBonuses(storeId: string): Promise<PayBonus[]>;
  savePayBonus(bonus: PayBonus): Promise<void>;
  deletePayBonus(id: string): Promise<void>;

  // Paragony i zwroty
  listReceipts(storeId: string): Promise<Receipt[]>;
  saveReceipt(receipt: Receipt): Promise<void>;
  listRefunds(storeId: string): Promise<Refund[]>;
  saveRefund(refund: Refund): Promise<void>;
}

/** Klucz publiczny Supabase: publishable (nowy system, sb_publishable_...) albo anon (starszy). */
export function supabasePublicKey(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
}

/** Zmienna z NEXT_PUBLIC_SUPABASE_URL ustawiona = tryb Supabase; brak = tryb lokalny. */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && supabasePublicKey());
}

let backendPromise: Promise<Backend> | null = null;

/** Zwraca pojedynczą instancję magazynu (tworzy ją przy pierwszym użyciu). */
export function getBackend(): Promise<Backend> {
  if (!backendPromise) {
    backendPromise = (async () => {
      let backend: Backend;
      if (isSupabaseConfigured()) {
        const { SupabaseBackend } = await import("./supabase-backend");
        backend = new SupabaseBackend();
      } else {
        const { LocalBackend } = await import("./local-backend");
        backend = new LocalBackend();
      }
      await backend.ready();
      return backend;
    })();
  }
  return backendPromise;
}

/** Tworzy nowy sklep (sprawdza unikalność loginu) i wypełnia go danymi startowymi. */
export async function createStore(backend: Backend, input: StoreInput, fullCatalog = true): Promise<Store> {
  if (!input.login.trim()) throw new Error("Podaj login sklepu.");
  if (!/^[a-zA-Z0-9._-]{3,}$/.test(input.login.trim())) throw new Error("Login sklepu: min. 3 znaki (litery, cyfry, . _ -).");
  if (input.password.length < 4) throw new Error("Hasło sklepu musi mieć min. 4 znaki.");
  if (!input.name.trim()) throw new Error("Podaj nazwę sklepu.");
  const stores = await backend.listStores();
  if (stores.some((s) => s.login.toLowerCase() === input.login.trim().toLowerCase())) {
    throw new Error("Taki login sklepu już istnieje.");
  }
  const store = buildStore(input);
  await backend.insertStore(store);
  try {
    await seedStoreContent(backend, store.id, fullCatalog);
  } catch (e) {
    // Sprzątamy niedokończony sklep.
    await backend.updateStore({ ...store, blocked: true });
    throw e;
  }
  return store;
}

/** Zakłada konto administratora i sklep demo w trybie lokalnym (pierwsze uruchomienie). */
export async function initLocalDefaults(backend: Backend): Promise<void> {
  // Jeśli sklepów nie ma, powstaje sklep demo z pełną zawartością.
  const stores = await backend.listStores();
  if (stores.length === 0) {
    await createStore(
      backend,
      {
        name: DEMO_STORE.name,
        address: DEMO_STORE.address,
        login: DEMO_STORE.login,
        password: DEMO_STORE.password,
        pointsPercent: DEMO_STORE.pointsPercent,
        paperWidth: DEMO_STORE.paperWidth,
      },
      true,
    );
  }
}

export { hashSecret };
