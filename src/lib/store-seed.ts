// Tworzenie sklepu z domyślną zawartością (kategorie, produkty, rabaty, pracownicy, klienci).
import type { Backend } from "./backend";
import { DEMO_CUSTOMERS, DEMO_DISCOUNTS, DEMO_STAFF, type SeedCategory, type SeedProduct } from "./seed";
import { hashSecret } from "./hash";
import { newId } from "./ids";
import { isManagerRole, makeManagerCardCode } from "./staff-card";
import seedCatalog from "@/data/seed-catalog.json";
import type { Category, Customer, Discount, Product, Staff, Store, VatRate } from "./types";

interface CatalogShape {
  categories: SeedCategory[];
  products: SeedProduct[];
}

const catalog = seedCatalog as unknown as CatalogShape;

export const SEED_PRODUCT_COUNT = catalog.products.length;
export const SEED_CATEGORY_COUNT = catalog.categories.length;

/** Kategorie sklepu demo (bez zapisu do bazy). */
export function seedCategories(storeId: string): Category[] {
  return catalog.categories.map((c) => ({
    id: `${storeId}_${c.id}`,
    storeId,
    name: c.name,
    emoji: c.emoji,
    color: c.color,
    order: c.order,
  }));
}

/** Produkty sklepu demo (bez zapisu do bazy). */
export function seedProducts(storeId: string): Product[] {
  return catalog.products.map((p) => ({
    id: `${storeId}_${p.id}`,
    storeId,
    name: p.name,
    price: p.price,
    vat: p.vat as VatRate,
    categoryId: `${storeId}_${p.categoryId}`,
    image: p.image,
    byWeight: p.byWeight,
    unit: p.unit,
    barcode: p.barcode,
  }));
}

export function defaultCategories(storeId: string): Category[] {
  return [
    { id: newId("cat"), storeId, name: "Napoje", emoji: "🥤", color: "#dbeafe", order: 0 },
    { id: newId("cat"), storeId, name: "Słodycze", emoji: "🍫", color: "#fce7f3", order: 1 },
    { id: newId("cat"), storeId, name: "Artykuły suche", emoji: "🍝", color: "#ffedd5", order: 2 },
  ];
}

export function buildStore(input: {
  name: string;
  address: string;
  login: string;
  password: string;
  pointsPercent: number;
  paperWidth: 58 | 80;
}): Store {
  return {
    id: newId("st"),
    name: input.name.trim(),
    address: input.address.trim(),
    login: input.login.trim(),
    passwordHash: hashSecret(input.password),
    blocked: false,
    createdAt: new Date().toISOString(),
    pointsPercent: input.pointsPercent,
    paperWidth: input.paperWidth,
    receiptCounter: 0,
  };
}

/** Zapisuje pełną zawartość startową sklepu przez dowolny backend (lokalny lub Supabase). */
export async function seedStoreContent(backend: Backend, storeId: string, fullCatalog = true): Promise<void> {
  if (fullCatalog) {
    await backend.saveCategories(seedCategories(storeId));
    await backend.saveProducts(seedProducts(storeId));
  } else {
    await backend.saveCategories(defaultCategories(storeId));
  }
  const discounts: Discount[] = DEMO_DISCOUNTS.map((d) => ({ id: newId("dsc"), storeId, ...d }));
  await backend.saveDiscounts(discounts);
  const usedCodes: string[] = [];
  const staff: Staff[] = DEMO_STAFF.map((s) => {
    const cardCode = isManagerRole(s.role) ? makeManagerCardCode(usedCodes) : null;
    if (cardCode) usedCodes.push(cardCode);
    return {
      id: newId("stf"),
      storeId,
      name: s.name,
      role: s.role,
      pinHash: hashSecret(s.pin),
      createdAt: new Date().toISOString(),
      cardCode,
    };
  });
  await backend.saveStaffBatch?.(staff);
  if (!backend.saveStaffBatch) for (const s of staff) await backend.saveStaff(s);
  const customers: Customer[] = DEMO_CUSTOMERS.map((c) => ({
    id: newId("cus"),
    storeId,
    firstName: c.firstName,
    lastName: c.lastName,
    number: c.number,
    points: c.points,
    createdAt: new Date().toISOString(),
  }));
  await backend.saveCustomers(customers);
}
