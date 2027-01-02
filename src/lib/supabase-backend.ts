// Magazyn Supabase. Włączany automatycznie, gdy ustawione są NEXT_PUBLIC_SUPABASE_URL i NEXT_PUBLIC_SUPABASE_ANON_KEY
// (klucz publishable sb_publishable_... albo starszy anon).
// Tabele i polityki dostępu: supabase/schema.sql
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabasePublicKey, type Backend } from "./backend";
import { hashSecret } from "./hash";
import type {
  AdminAccount,
  Category,
  Coupon,
  CouponStatus,
  CouponType,
  Customer,
  Discount,
  PayBonus,
  PayRate,
  Product,
  Promotion,
  PromotionDiscountType,
  PromotionKind,
  PromotionScope,
  Receipt,
  Refund,
  Shift,
  Staff,
  Store,
  VatRate,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const vatFromDb = (v: unknown): VatRate => (String(v) === "zw" ? "zw" : (Number(v) as VatRate));

const storeFromRow = (r: Row): Store => ({
  id: r.id,
  name: r.name,
  address: r.address ?? "",
  login: r.login,
  passwordHash: r.password_hash,
  blocked: Boolean(r.blocked),
  createdAt: r.created_at,
  pointsPercent: Number(r.points_percent ?? 0),
  paperWidth: Number(r.paper_width ?? 58) === 80 ? 80 : 58,
  receiptCounter: Number(r.receipt_counter ?? 0),
});
const storeToRow = (s: Store): Row => ({
  id: s.id,
  name: s.name,
  address: s.address,
  login: s.login,
  password_hash: s.passwordHash,
  blocked: s.blocked,
  created_at: s.createdAt,
  points_percent: s.pointsPercent,
  paper_width: s.paperWidth,
  receipt_counter: s.receiptCounter,
});

const staffFromRow = (r: Row): Staff => ({
  id: r.id,
  storeId: r.store_id,
  name: r.name,
  role: r.role,
  pinHash: r.pin_hash ?? "",
  createdAt: r.created_at,
  cardCode: r.card_code ? String(r.card_code) : null,
});
const staffToRow = (s: Staff): Row => ({
  id: s.id,
  store_id: s.storeId,
  name: s.name,
  role: s.role,
  pin_hash: s.pinHash,
  created_at: s.createdAt,
  card_code: s.cardCode ?? null,
});

export const categoryFromRow = (r: Row): Category => ({
  id: r.id,
  storeId: r.store_id,
  name: r.name,
  emoji: r.emoji ?? "🛒",
  color: r.color ?? "#e2e8f0",
  order: Number(r.sort_order ?? 0),
});
const categoryToRow = (c: Category): Row => ({
  id: c.id,
  store_id: c.storeId,
  name: c.name,
  emoji: c.emoji,
  color: c.color,
  sort_order: c.order,
});

export const productFromRow = (r: Row): Product => ({
  id: r.id,
  storeId: r.store_id,
  name: r.name,
  price: Number(r.price),
  vat: vatFromDb(r.vat),
  categoryId: r.category_id,
  image: r.image ?? "/images/placeholder.svg",
  byWeight: Boolean(r.by_weight),
  unit: r.unit === "kg" ? "kg" : "szt",
  barcode: r.barcode ? String(r.barcode) : null,
});
const productToRow = (p: Product): Row => ({
  id: p.id,
  store_id: p.storeId,
  name: p.name,
  price: p.price,
  vat: String(p.vat),
  category_id: p.categoryId,
  image: p.image,
  by_weight: p.byWeight,
  unit: p.unit,
  barcode: p.barcode,
});

export const discountFromRow = (r: Row): Discount => ({
  id: r.id,
  storeId: r.store_id,
  name: r.name,
  type: r.type === "amount" ? "amount" : "percent",
  value: Number(r.value),
});
const discountToRow = (d: Discount): Row => ({
  id: d.id,
  store_id: d.storeId,
  name: d.name,
  type: d.type,
  value: d.value,
});

const promoKindFromDb = (v: unknown): PromotionKind => (v === "cart" ? "cart" : v === "loyalty" ? "loyalty" : "product");
const promoScopeFromDb = (v: unknown): PromotionScope =>
  v === "product" || v === "category" || v === "category_except" ? v : "all";
const promoDiscountFromDb = (v: unknown): PromotionDiscountType =>
  v === "amount" ||
  v === "amount_per_unit" ||
  v === "bundle_price" ||
  v === "next_free" ||
  v === "next_penny" ||
  v === "next_percent" ||
  v === "next_price" ||
  v === "next_amount"
    ? v
    : "percent";

export const promotionFromRow = (r: Row): Promotion => ({
  id: r.id,
  storeId: r.store_id,
  name: r.name ?? "",
  kind: promoKindFromDb(r.kind),
  active: r.active !== false,
  productId: r.product_id ?? null,
  mode: r.mode === "quantity" || String(r.discount_type ?? "").startsWith("next_") ? "quantity" : "always",
  minQty: Number(r.min_qty ?? 1),
  extraQty: Number(r.extra_qty ?? 1),
  threshold: Number(r.threshold ?? 0),
  scope: promoScopeFromDb(r.scope),
  categoryId: r.category_id ?? null,
  discountType: promoDiscountFromDb(r.discount_type),
  value: Number(r.value ?? 0),
  source: r.source === "auto" ? "auto" : "manual",
  expiresAt: r.expires_at ?? null,
  usageLimit: r.usage_limit == null ? null : Number(r.usage_limit),
  usageCount: Number(r.usage_count ?? 0),
  autoDay: r.auto_day ?? null,
});
export const promotionToRow = (p: Promotion): Row => ({
  id: p.id,
  store_id: p.storeId,
  name: p.name,
  kind: p.kind,
  active: p.active,
  product_id: p.productId ?? null,
  mode: p.mode ?? "always",
  min_qty: p.minQty ?? 1,
  extra_qty: p.extraQty ?? 1,
  threshold: p.threshold ?? 0,
  scope: p.scope ?? "all",
  category_id: p.categoryId ?? null,
  discount_type: p.discountType,
  value: p.value,
  source: p.source ?? "manual",
  expires_at: p.expiresAt ?? null,
  usage_limit: p.usageLimit ?? null,
  usage_count: p.usageCount ?? 0,
  auto_day: p.autoDay ?? null,
});

const couponTypeFromDb = (v: unknown): CouponType =>
  v === "amount" ||
  v === "bundle_price" ||
  v === "next_free" ||
  v === "free_product" ||
  v === "penny_product" ||
  v === "zloty_product"
    ? v
    : "percent";
const couponStatusFromDb = (v: unknown): CouponStatus => (v === "used" || v === "cancelled" ? v : "active");
export const couponFromRow = (r: Row): Coupon => ({
  id: r.id,
  storeId: r.store_id,
  customerId: r.customer_id,
  name: r.name ?? "",
  type: couponTypeFromDb(r.type),
  value: Number(r.value ?? 0),
  productId: r.product_id ?? null,
  minQty: Number(r.min_qty ?? 1),
  extraQty: Number(r.extra_qty ?? 1),
  status: couponStatusFromDb(r.status),
  createdAt: r.created_at,
  expiresAt: r.expires_at ?? null,
  usedAt: r.used_at ?? null,
  usedReceiptId: r.used_receipt_id ?? null,
  source: r.source === "auto" ? "auto" : "manual",
  autoDay: r.auto_day ?? null,
});
export const couponToRow = (c: Coupon): Row => ({
  id: c.id,
  store_id: c.storeId,
  customer_id: c.customerId,
  name: c.name,
  type: c.type,
  value: c.value,
  product_id: c.productId ?? null,
  min_qty: c.minQty ?? 1,
  extra_qty: c.extraQty ?? 1,
  status: c.status,
  created_at: c.createdAt,
  expires_at: c.expiresAt ?? null,
  used_at: c.usedAt ?? null,
  used_receipt_id: c.usedReceiptId ?? null,
  source: c.source,
  auto_day: c.autoDay ?? null,
});

export const customerFromRow = (r: Row): Customer => ({
  id: r.id,
  storeId: r.store_id,
  firstName: r.first_name,
  lastName: r.last_name,
  number: String(r.number),
  points: Number(r.points ?? 0),
  createdAt: r.created_at,
});
const customerToRow = (c: Customer): Row => ({
  id: c.id,
  store_id: c.storeId,
  first_name: c.firstName,
  last_name: c.lastName,
  number: c.number,
  points: c.points,
  created_at: c.createdAt,
});

export const shiftFromRow = (r: Row): Shift => ({
  id: r.id,
  storeId: r.store_id,
  openedAt: r.opened_at,
  openedById: r.opened_by_id,
  openedByName: r.opened_by_name,
  closedAt: r.closed_at ?? null,
  closedById: r.closed_by_id ?? null,
  closedByName: r.closed_by_name ?? null,
  work: Array.isArray(r.work) ? r.work : [],
  report: r.report ?? null,
});
const shiftToRow = (s: Shift): Row => ({
  id: s.id,
  store_id: s.storeId,
  opened_at: s.openedAt,
  opened_by_id: s.openedById,
  opened_by_name: s.openedByName,
  closed_at: s.closedAt ?? null,
  closed_by_id: s.closedById ?? null,
  closed_by_name: s.closedByName ?? null,
  work: s.work,
  report: s.report,
});

const payRateFromRow = (r: Row): PayRate => ({
  id: r.id,
  storeId: r.store_id,
  staffId: r.staff_id,
  hourlyRate: Number(r.hourly_rate ?? 0),
  updatedAt: r.updated_at,
});
const payRateToRow = (p: PayRate): Row => ({
  id: p.id,
  store_id: p.storeId,
  staff_id: p.staffId,
  hourly_rate: Math.round(p.hourlyRate),
  updated_at: p.updatedAt,
});

const payBonusFromRow = (r: Row): PayBonus => ({
  id: r.id,
  storeId: r.store_id,
  staffId: r.staff_id,
  name: r.name ?? "",
  amount: Number(r.amount ?? 0),
  kind: r.kind === "allowance" ? "allowance" : r.kind === "penalty" ? "penalty" : "bonus",
  createdAt: r.created_at,
});
const payBonusToRow = (b: PayBonus): Row => ({
  id: b.id,
  store_id: b.storeId,
  staff_id: b.staffId,
  name: b.name,
  amount: Math.round(b.amount),
  kind: b.kind,
  created_at: b.createdAt,
});

export const receiptFromRow = (r: Row): Receipt => ({
  id: r.id,
  storeId: r.store_id,
  number: r.number,
  createdAt: r.created_at,
  staffId: r.staff_id,
  staffName: r.staff_name,
  customerId: r.customer_id,
  customerName: r.customer_name,
  customerNumber: r.customer_number,
  items: r.items ?? [],
  subtotal: Number(r.subtotal),
  discountTotal: Number(r.discount_total),
  discountLabel: r.discount_label ?? "",
  pointsUsed: Number(r.points_used ?? 0),
  total: Number(r.total),
  payment: r.payment === "cash" ? "cash" : "card",
  cashGiven: Number(r.cash_given ?? 0),
  change: Number(r.change ?? 0),
  pointsEarned: Number(r.points_earned ?? 0),
  refundedTotal: Number(r.refunded_total ?? 0),
});
export const receiptToRow = (r: Receipt): Row => ({
  id: r.id,
  store_id: r.storeId,
  number: r.number,
  created_at: r.createdAt,
  staff_id: r.staffId,
  staff_name: r.staffName,
  customer_id: r.customerId,
  customer_name: r.customerName,
  customer_number: r.customerNumber,
  items: r.items,
  subtotal: r.subtotal,
  discount_total: r.discountTotal,
  discount_label: r.discountLabel,
  points_used: r.pointsUsed,
  total: r.total,
  payment: r.payment,
  cash_given: r.cashGiven,
  change: r.change,
  points_earned: r.pointsEarned,
  refunded_total: r.refundedTotal,
});

export const refundFromRow = (r: Row): Refund => ({
  id: r.id,
  storeId: r.store_id,
  receiptId: r.receipt_id,
  receiptNumber: r.receipt_number,
  createdAt: r.created_at,
  staffId: r.staff_id,
  staffName: r.staff_name,
  customerId: r.customer_id,
  customerName: r.customer_name,
  items: r.items ?? [],
  amount: Number(r.amount),
  method: r.method === "points" ? "points" : r.method === "cardpay" ? "cardpay" : r.method === "bank" ? "bank" : "cash",
});
export const refundToRow = (r: Refund): Row => ({
  id: r.id,
  store_id: r.storeId,
  receipt_id: r.receiptId,
  receipt_number: r.receiptNumber,
  created_at: r.createdAt,
  staff_id: r.staffId,
  staff_name: r.staffName,
  customer_id: r.customerId,
  customer_name: r.customerName,
  items: r.items,
  amount: r.amount,
  method: r.method,
});

function check<T>(res: { data: T; error: unknown }, what: string): T {
  if (res.error) {
    const e = res.error as { message?: string };
    throw new Error(`Baza Supabase (${what}): ${e.message ?? "nieznany błąd"}`);
  }
  return res.data;
}

async function chunkedUpsert(table: string, rows: Row[], size = 400): Promise<void> {
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size);
    const res = await client().from(table).upsert(part);
    check(res, table);
  }
}

let cached: SupabaseClient | null = null;
function client(): SupabaseClient {
  if (!cached) {
    const isBrowser = typeof window !== "undefined";
    if (isBrowser) {
      // W przeglądarce nie ma klucza serwerowego: każde żądanie idzie przez przekaźnik /api/kasa-db.
      const browserFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const req = input instanceof Request ? input : new Request(input, init);
        const url = new URL(req.url);
        const headers: Record<string, string> = {};
        req.headers.forEach((value, key) => {
          if (["accept", "content-type", "prefer", "range", "accept-profile", "content-profile"].includes(key.toLowerCase())) {
            headers[key] = value;
          }
        });
        let body: string | undefined;
        if (req.method !== "GET" && req.method !== "HEAD") {
          body = await req.text();
        }
        return fetch("/api/kasa-db", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ method: req.method, path: url.pathname + url.search, headers, body }),
        });
      };
      cached = createClient(window.location.origin, "proxy", {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: browserFetch as typeof fetch },
      });
    } else {
      const key = process.env.KASA_SUPABASE_SERVICE_KEY || supabasePublicKey();
      cached = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }
  return cached;
}

export class SupabaseBackend implements Backend {
  mode = "supabase" as const;

  async ready(): Promise<void> {
    // Nic do przygotowania – tabele i dane startowe zakłada plik supabase/schema.sql.
  }

  async adminLogin(login: string, password: string): Promise<AdminAccount | null> {
    const res = await client()
      .from("admins")
      .select("id, login, password_hash")
      .eq("login", login.trim().toLowerCase())
      .maybeSingle();
    const row = check(res, "admins");
    if (!row || row.password_hash !== hashSecret(password)) return null;
    return { id: row.id, login: row.login, passwordHash: row.password_hash };
  }

  async changeAdminPassword(oldPassword: string, newPassword: string): Promise<boolean> {
    const res = await client().from("admins").select("id, password_hash").eq("password_hash", hashSecret(oldPassword));
    const rows = check(res, "admins") ?? [];
    if (rows.length === 0) return false;
    for (const r of rows) {
      check(await client().from("admins").update({ password_hash: hashSecret(newPassword) }).eq("id", r.id), "admins");
    }
    return true;
  }

  async listStores(): Promise<Store[]> {
    const res = await client().from("stores").select("*").order("created_at", { ascending: true });
    return (check(res, "stores") ?? []).map(storeFromRow);
  }
  async insertStore(store: Store): Promise<void> {
    check(await client().from("stores").insert(storeToRow(store)), "stores");
  }
  async updateStore(store: Store): Promise<void> {
    check(await client().from("stores").update(storeToRow(store)).eq("id", store.id), "stores");
  }
  async getStore(id: string): Promise<Store | null> {
    const res = await client().from("stores").select("*").eq("id", id).maybeSingle();
    const row = check(res, "stores");
    return row ? storeFromRow(row) : null;
  }

  async storeLogin(login: string, password: string): Promise<{ ok: true; store: Store } | { ok: false; error: string }> {
    const res = await client().from("stores").select("*").ilike("login", login.trim()).maybeSingle();
    const row = check(res, "stores");
    if (!row || row.password_hash !== hashSecret(password)) return { ok: false, error: "Błędny login lub hasło sklepu." };
    const store = storeFromRow(row);
    if (store.blocked) return { ok: false, error: "Ten sklep jest zablokowany. Skontaktuj się z administratorem." };
    return { ok: true, store };
  }

  async listStaff(storeId: string): Promise<Staff[]> {
    const res = await client().from("staff").select("*").eq("store_id", storeId).order("created_at", { ascending: true });
    return (check(res, "staff") ?? []).map(staffFromRow);
  }
  async listStaffPublic(storeId: string): Promise<Staff[]> {
    const response = await fetch("/api/kasa-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-bank-request": "1" },
      body: JSON.stringify({ action: "staff-list", store: storeId }),
    });
    if (!response.ok) throw new Error("Nie udało się pobrać listy pracowników. Spróbuj ponownie.");
    const { staff } = await response.json();
    return (staff as Row[]).map(staffFromRow);
  }
  async saveStaff(staff: Staff): Promise<void> {
    check(await client().from("staff").upsert(staffToRow(staff)), "staff");
  }
  async saveStaffBatch(staff: Staff[]): Promise<void> {
    await chunkedUpsert("staff", staff.map(staffToRow));
  }
  async deleteStaff(id: string): Promise<void> {
    check(await client().from("staff").delete().eq("id", id), "staff");
  }

  async listCategories(storeId: string): Promise<Category[]> {
    const res = await client().from("categories").select("*").eq("store_id", storeId).order("sort_order", { ascending: true });
    return (check(res, "categories") ?? []).map(categoryFromRow);
  }
  async saveCategory(category: Category): Promise<void> {
    check(await client().from("categories").upsert(categoryToRow(category)), "categories");
  }
  async saveCategories(list: Category[]): Promise<void> {
    await chunkedUpsert("categories", list.map(categoryToRow));
  }
  async deleteCategory(id: string): Promise<void> {
    check(await client().from("categories").delete().eq("id", id), "categories");
  }

  async listProducts(storeId: string): Promise<Product[]> {
    const out: Product[] = [];
    const page = 1000;
    for (let from = 0; ; from += page) {
      const res = await client()
        .from("products")
        .select("*")
        .eq("store_id", storeId)
        .order("id", { ascending: true })
        .range(from, from + page - 1);
      const rows = check(res, "products") ?? [];
      out.push(...rows.map(productFromRow));
      if (rows.length < page) break;
    }
    return out;
  }
  async saveProduct(product: Product): Promise<void> {
    check(await client().from("products").upsert(productToRow(product)), "products");
  }
  async saveProducts(list: Product[]): Promise<void> {
    await chunkedUpsert("products", list.map(productToRow), 400);
  }
  async deleteProduct(id: string): Promise<void> {
    check(await client().from("products").delete().eq("id", id), "products");
  }

  async listDiscounts(storeId: string): Promise<Discount[]> {
    const res = await client().from("discounts").select("*").eq("store_id", storeId);
    return (check(res, "discounts") ?? []).map(discountFromRow);
  }
  async saveDiscount(discount: Discount): Promise<void> {
    check(await client().from("discounts").upsert(discountToRow(discount)), "discounts");
  }
  async saveDiscounts(list: Discount[]): Promise<void> {
    await chunkedUpsert("discounts", list.map(discountToRow));
  }
  async deleteDiscount(id: string): Promise<void> {
    check(await client().from("discounts").delete().eq("id", id), "discounts");
  }

  async listPromotions(storeId: string): Promise<Promotion[]> {
    const res = await client().from("promotions").select("*").eq("store_id", storeId).order("created_at", { ascending: true });
    return (check(res, "promotions") ?? []).map(promotionFromRow);
  }
  async savePromotion(promotion: Promotion): Promise<void> {
    check(await client().from("promotions").upsert(promotionToRow(promotion)), "promotions");
  }
  async deletePromotion(id: string): Promise<void> {
    check(await client().from("promotions").delete().eq("id", id), "promotions");
  }

  async listCustomers(storeId: string): Promise<Customer[]> {
    const res = await client().from("customers").select("*").eq("store_id", storeId).order("created_at", { ascending: true });
    return (check(res, "customers") ?? []).map(customerFromRow);
  }
  async saveCustomer(customer: Customer): Promise<void> {
    check(await client().from("customers").upsert(customerToRow(customer)), "customers");
  }
  async saveCustomers(list: Customer[]): Promise<void> {
    await chunkedUpsert("customers", list.map(customerToRow));
  }
  async deleteCustomer(id: string): Promise<void> {
    check(await client().from("customers").delete().eq("id", id), "customers");
  }

  async listCoupons(storeId: string): Promise<Coupon[]> {
    const res = await client().from("coupons").select("*").eq("store_id", storeId).order("created_at", { ascending: false });
    return (check(res, "coupons") ?? []).map(couponFromRow);
  }
  async saveCoupon(coupon: Coupon): Promise<void> {
    check(await client().from("coupons").upsert(couponToRow(coupon)), "coupons");
  }
  async saveCoupons(list: Coupon[]): Promise<void> {
    await chunkedUpsert("coupons", list.map(couponToRow));
  }
  async deleteCoupon(id: string): Promise<void> {
    check(await client().from("coupons").delete().eq("id", id), "coupons");
  }

  async getSetting(storeId: string, key: string): Promise<unknown | null> {
    const res = await client().from("app_settings").select("value").eq("store_id", storeId).eq("key", key).maybeSingle();
    const row = check(res, "app_settings");
    return row ? row.value : null;
  }
  async saveSetting(storeId: string, key: string, value: unknown): Promise<void> {
    const res = await client()
      .from("app_settings")
      .upsert({ store_id: storeId, key, value, updated_at: new Date().toISOString() });
    check(res, "app_settings");
  }

  async listShifts(storeId: string): Promise<Shift[]> {
    const res = await client().from("shifts").select("*").eq("store_id", storeId).order("opened_at", { ascending: false });
    return (check(res, "shifts") ?? []).map(shiftFromRow);
  }
  async saveShift(shift: Shift): Promise<void> {
    check(await client().from("shifts").upsert(shiftToRow(shift)), "shifts");
  }

  async listPayRates(storeId: string): Promise<PayRate[]> {
    const res = await client().from("pay_rates").select("*").eq("store_id", storeId);
    return (check(res, "pay_rates") ?? []).map(payRateFromRow);
  }
  async savePayRate(rate: PayRate): Promise<void> {
    check(await client().from("pay_rates").upsert(payRateToRow(rate)), "pay_rates");
  }
  async listPayBonuses(storeId: string): Promise<PayBonus[]> {
    const res = await client().from("pay_bonuses").select("*").eq("store_id", storeId).order("created_at", { ascending: true });
    return (check(res, "pay_bonuses") ?? []).map(payBonusFromRow);
  }
  async savePayBonus(bonus: PayBonus): Promise<void> {
    check(await client().from("pay_bonuses").upsert(payBonusToRow(bonus)), "pay_bonuses");
  }
  async deletePayBonus(id: string): Promise<void> {
    check(await client().from("pay_bonuses").delete().eq("id", id), "pay_bonuses");
  }

  async listReceipts(storeId: string): Promise<Receipt[]> {
    const res = await client().from("receipts").select("*").eq("store_id", storeId).order("created_at", { ascending: false });
    return (check(res, "receipts") ?? []).map(receiptFromRow);
  }
  async saveReceipt(receipt: Receipt): Promise<void> {
    check(await client().from("receipts").upsert(receiptToRow(receipt)), "receipts");
  }
  async listRefunds(storeId: string): Promise<Refund[]> {
    const res = await client().from("refunds").select("*").eq("store_id", storeId).order("created_at", { ascending: false });
    return (check(res, "refunds") ?? []).map(refundFromRow);
  }
  async saveRefund(refund: Refund): Promise<void> {
    check(await client().from("refunds").upsert(refundToRow(refund)), "refunds");
  }
}
