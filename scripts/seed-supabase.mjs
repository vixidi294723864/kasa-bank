// Alternatywa dla wklejania supabase/seed.sql: wgrywa dane startowe sklepu demo przez API Supabase.
// Wymaga w .env.local (lub w zmiennych środowiskowych):
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (klucz tajny sb_secret_... albo service_role)
// Gdy brak klucza tajnego, skrypt spróbuje klucza publicznego (publishable sb_publishable_... / anon).
// Uruchomienie: npm run supabase:seed
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import "dotenv/config";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("Brak NEXT_PUBLIC_SUPABASE_URL lub SUPABASE_SERVICE_ROLE_KEY. Uzupełnij .env.local.");
  process.exit(1);
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn("Uwaga: używam klucza publicznego (brak SUPABASE_SERVICE_ROLE_KEY). Skrypt zadziała, jeśli polityki RLS są ustawione jak w schema.sql.");
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const catalog = JSON.parse(fs.readFileSync("src/data/seed-catalog.json", "utf8"));
const STORE = "store_demo";

async function upsert(table, rows, size = 400) {
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size);
    const { error } = await supabase.from(table).upsert(part);
    if (error) throw new Error(`${table}: ${error.message}`);
    process.stdout.write(`\r${table}: ${Math.min(i + size, rows.length)}/${rows.length}`);
  }
  process.stdout.write("\n");
}

const categories = catalog.categories.map((c) => ({
  id: `${STORE}_${c.id}`,
  store_id: STORE,
  name: c.name,
  emoji: c.emoji,
  color: c.color,
  sort_order: c.order,
}));

const products = catalog.products.map((p) => ({
  id: `${STORE}_${p.id}`,
  store_id: STORE,
  name: p.name,
  price: p.price,
  vat: String(p.vat),
  category_id: `${STORE}_${p.categoryId}`,
  image: p.image,
  by_weight: p.byWeight,
  unit: p.unit,
  barcode: p.barcode,
}));

try {
  // Sklep i pracownicy są w schema.sql, ale upewniamy się, że istnieją (gdyby ktoś uruchomił tylko ten skrypt).
  const { error: storeErr } = await supabase.from("stores").upsert({
    id: STORE,
    name: "Sklep Demo Sawrka",
    address: "ul. Przykładowa 12, 00-001 Warszawa",
    login: "demo",
    password_hash: "bcef309e7d32f54ae5d58564fb5dc7b2635445e0c21e68a6f6a2000c3d8b9f1c",
    blocked: false,
    points_percent: 5,
    paper_width: 58,
    receipt_counter: 0,
  });
  if (storeErr) throw new Error(`stores: ${storeErr.message}`);

  await upsert("categories", categories);
  await upsert("products", products);
  console.log(`Gotowe. Sklep demo: ${products.length} produktów w ${categories.length} kategoriach.`);
} catch (e) {
  console.error("Błąd:", e.message);
  console.error("Czy uruchomiłeś supabase/schema.sql w Supabase SQL Editor?");
  process.exit(1);
}
