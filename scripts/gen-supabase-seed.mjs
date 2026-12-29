// Generuje supabase/seed.sql – kategorie i produkty sklepu demo (store_demo) z src/data/seed-catalog.json.
// Uruchomienie: npm run supabase:gen-sql  (potem wklej supabase/seed.sql w Supabase SQL Editor)
import fs from "node:fs";

const catalog = JSON.parse(fs.readFileSync("src/data/seed-catalog.json", "utf8"));

const q = (s) => (s === null || s === undefined ? "null" : `'${String(s).replace(/'/g, "''")}'`);

const lines = [];
lines.push("-- ============================================================================");
lines.push("-- KasaSklep – dane startowe sklepu demo (store_demo): kategorie i produkty.");
lines.push("-- Uruchom NAJPIERW supabase/schema.sql, potem ten plik (SQL Editor -> Run).");
lines.push(`-- Produkty: ${catalog.products.length}, kategorie: ${catalog.categories.length}.`);
lines.push("-- ============================================================================");
lines.push("");

lines.push("insert into categories (id, store_id, name, emoji, color, sort_order) values");
lines.push(
  catalog.categories
    .map((c) => `  (${q(`store_demo_${c.id}`)}, 'store_demo', ${q(c.name)}, ${q(c.emoji)}, ${q(c.color)}, ${c.order})`)
    .join(",\n"),
);
lines.push("on conflict (id) do nothing;");
lines.push("");

// Partie po 200 wierszy, żeby zapytanie nie było zbyt długie.
const CHUNK = 200;
for (let i = 0; i < catalog.products.length; i += CHUNK) {
  const part = catalog.products.slice(i, i + CHUNK);
  lines.push("insert into products (id, store_id, name, price, vat, category_id, image, by_weight, unit, barcode) values");
  lines.push(
    part
      .map(
        (p) =>
          `  (${q(`store_demo_${p.id}`)}, 'store_demo', ${q(p.name)}, ${p.price}, ${q(String(p.vat))}, ${q(`store_demo_${p.categoryId}`)}, ${q(p.image)}, ${p.byWeight}, ${q(p.unit)}, ${q(p.barcode)})`,
      )
      .join(",\n"),
  );
  lines.push("on conflict (id) do nothing;");
  lines.push("");
}

fs.mkdirSync("supabase", { recursive: true });
fs.writeFileSync("supabase/seed.sql", lines.join("\n"));
console.log(`supabase/seed.sql: ${(fs.statSync("supabase/seed.sql").size / 1024).toFixed(0)} kB, produkty: ${catalog.products.length}`);
