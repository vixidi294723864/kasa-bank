// Magazyn lokalny: dane trzymane w przeglądarce (IndexedDB). Działa bez Supabase.
import type { Backend } from "./backend";
import { initLocalDefaults } from "./backend";
import { DEMO_ADMIN } from "./seed";
import { hashSecret } from "./hash";
import { newId } from "./ids";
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

const DB_NAME = "kasasklep";
const DB_VERSION = 4;
export const STORES = [
  "admins",
  "stores",
  "staff",
  "categories",
  "products",
  "discounts",
  "promotions",
  "customers",
  "coupons",
  "settings",
  "shifts",
  "pay_rates",
  "pay_bonuses",
  "receipts",
  "refunds",
] as const;
type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Ta przeglądarka nie obsługuje IndexedDB."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Nie udało się otworzyć bazy lokalnej."));
  });
  return dbPromise;
}

async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, "readonly").objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function getOne<T>(store: StoreName, id: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, "readonly").objectStore(store).get(id);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function put(store: StoreName, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function putMany(store: StoreName, values: unknown[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function remove(store: StoreName, id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function byStore<T extends { storeId: string }>(store: StoreName, storeId: string): Promise<T[]> {
  const all = await getAll<T>(store);
  return all.filter((x) => x.storeId === storeId);
}

export class LocalBackend implements Backend {
  mode = "local" as const;

  async ready(): Promise<void> {
    await openDb();
    const admins = await getAll<AdminAccount>("admins");
    if (admins.length === 0) {
      await put("admins", { id: newId("adm"), login: DEMO_ADMIN.login, passwordHash: hashSecret(DEMO_ADMIN.password) });
    }
    await initLocalDefaults(this);
  }

  async adminLogin(login: string, password: string) {
    const admins = await getAll<AdminAccount>("admins");
    const hash = hashSecret(password);
    return admins.find((a) => a.login.toLowerCase() === login.trim().toLowerCase() && a.passwordHash === hash) ?? null;
  }

  async changeAdminPassword(oldPassword: string, newPassword: string) {
    const admins = await getAll<AdminAccount>("admins");
    const admin = admins.find((a) => a.passwordHash === hashSecret(oldPassword));
    if (!admin) return false;
    await put("admins", { ...admin, passwordHash: hashSecret(newPassword) });
    return true;
  }

  listStores(): Promise<Store[]> {
    return getAll<Store>("stores");
  }
  async insertStore(store: Store) {
    await put("stores", store);
  }
  async updateStore(store: Store) {
    await put("stores", store);
  }
  async getStore(id: string) {
    return getOne<Store>("stores", id);
  }

  async storeLogin(login: string, password: string) {
    const stores = await this.listStores();
    const store = stores.find((s) => s.login.toLowerCase() === login.trim().toLowerCase());
    if (!store || store.passwordHash !== hashSecret(password)) return { ok: false as const, error: "Błędny login lub hasło sklepu." };
    if (store.blocked) return { ok: false as const, error: "Ten sklep jest zablokowany. Skontaktuj się z administratorem." };
    return { ok: true as const, store };
  }

  listStaff(storeId: string) {
    return byStore<Staff>("staff", storeId);
  }
  listStaffPublic(storeId: string) {
    return byStore<Staff>("staff", storeId).then((rows) => rows.map((s) => ({ ...s, pinHash: "", cardCode: null })));
  }
  async saveStaff(staff: Staff) {
    await put("staff", staff);
  }
  async deleteStaff(id: string) {
    await remove("staff", id);
  }

  listCategories(storeId: string) {
    return byStore<Category>("categories", storeId);
  }
  async saveCategory(category: Category) {
    await put("categories", category);
  }
  async saveCategories(list: Category[]) {
    await putMany("categories", list);
  }
  async deleteCategory(id: string) {
    await remove("categories", id);
  }

  listProducts(storeId: string) {
    return byStore<Product>("products", storeId);
  }
  async saveProduct(product: Product) {
    await put("products", product);
  }
  async saveProducts(list: Product[]) {
    // Zapis partiami, żeby nie blokować przeglądarki.
    for (let i = 0; i < list.length; i += 400) await putMany("products", list.slice(i, i + 400));
  }
  async deleteProduct(id: string) {
    await remove("products", id);
  }

  listDiscounts(storeId: string) {
    return byStore<Discount>("discounts", storeId);
  }
  async saveDiscount(discount: Discount) {
    await put("discounts", discount);
  }
  async saveDiscounts(list: Discount[]) {
    await putMany("discounts", list);
  }
  async deleteDiscount(id: string) {
    await remove("discounts", id);
  }

  listPromotions(storeId: string) {
    return byStore<Promotion>("promotions", storeId);
  }
  async savePromotion(promotion: Promotion) {
    await put("promotions", promotion);
  }
  async deletePromotion(id: string) {
    await remove("promotions", id);
  }

  listCoupons(storeId: string) {
    return byStore<Coupon>("coupons", storeId);
  }
  async saveCoupon(coupon: Coupon) {
    await put("coupons", coupon);
  }
  async saveCoupons(list: Coupon[]) {
    await putMany("coupons", list);
  }
  async deleteCoupon(id: string) {
    await remove("coupons", id);
  }

  async getSetting(storeId: string, key: string) {
    const row = await getOne<{ id: string; storeId: string; key: string; value: unknown }>("settings", `${storeId}:${key}`);
    return row ? row.value : null;
  }
  async saveSetting(storeId: string, key: string, value: unknown) {
    await put("settings", { id: `${storeId}:${key}`, storeId, key, value });
  }

  listCustomers(storeId: string) {
    return byStore<Customer>("customers", storeId);
  }
  async saveCustomer(customer: Customer) {
    await put("customers", customer);
  }
  async saveCustomers(list: Customer[]) {
    await putMany("customers", list);
  }
  async deleteCustomer(id: string) {
    await remove("customers", id);
  }

  listShifts(storeId: string) {
    return byStore<Shift>("shifts", storeId);
  }
  async saveShift(shift: Shift) {
    await put("shifts", shift);
  }

  listPayRates(storeId: string) {
    return byStore<PayRate>("pay_rates", storeId);
  }
  async savePayRate(rate: PayRate) {
    await put("pay_rates", rate);
  }
  listPayBonuses(storeId: string) {
    return byStore<PayBonus>("pay_bonuses", storeId);
  }
  async savePayBonus(bonus: PayBonus) {
    await put("pay_bonuses", bonus);
  }
  async deletePayBonus(id: string) {
    await remove("pay_bonuses", id);
  }

  listReceipts(storeId: string) {
    return byStore<Receipt>("receipts", storeId);
  }
  async saveReceipt(receipt: Receipt) {
    await put("receipts", receipt);
  }
  listRefunds(storeId: string) {
    return byStore<Refund>("refunds", storeId);
  }
  async saveRefund(refund: Refund) {
    await put("refunds", refund);
  }
}
