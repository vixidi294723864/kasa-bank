// Generuje plik src/data/seed-catalog.json na podstawie katalogu i pobranych zdjęć.
// Uruchomienie: npm run products:generate
import fs from "node:fs";
import path from "node:path";
import { catalog } from "./catalog/index.mjs";

const ROOT = process.cwd();
const MAP = path.join(ROOT, "scripts", ".cache", "images.json");
const OUT = path.join(ROOT, "src", "data", "seed-catalog.json");
const KG_SUFFIX = ["z Polski", "ekologiczne", "premium", "extra", "z lokalnych upraw"];

const images = fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP, "utf8")) : {};

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function roundPrice(p) {
  return Math.max(0.49, Math.round(p * 2) / 2 - 0.01);
}

function ean13(digits12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  return digits12 + String((10 - (sum % 10)) % 10);
}

const categories = [];
const products = [];
let counter = 0;

catalog.forEach((cat, catIdx) => {
  categories.push({ id: cat.id, name: cat.name, emoji: cat.emoji, color: cat.color, order: catIdx });

  // Zdjęcie zapasowe dla kategorii (gdy czegoś brakuje).
  let catFallback = "/images/placeholder.svg";
  for (let i = 0; i < cat.items.length && catFallback.endsWith(".svg"); i++) {
    const first = (images[`${cat.id}/${i}`] ?? [])[0];
    if (first?.file) catFallback = first.file;
  }

  cat.items.forEach((it, idx) => {
    const [name, , min, max, vat, opts] = it;
    const kg = opts === "kg";
    let count;
    let brands = cat.brands;
    if (kg) count = cat.kgN ?? 3;
    else if (opts && typeof opts === "object") {
      count = opts.n ?? cat.n;
      if (opts.brands) brands = opts.brands.split(";");
    } else count = cat.n;
    if (!kg) count = Math.min(count, brands.length);

    const imgs = images[`${cat.id}/${idx}`] ?? [];
    for (let v = 0; v < count; v++) {
      let fullName;
      if (kg) fullName = v === 0 ? name : `${name} ${KG_SUFFIX[v - 1] ?? `partia ${v + 1}`}`;
      else fullName = `${brands[v]} ${name}`;

      const h = hash(`${cat.id}|${fullName}`);
      const r = (h % 10000) / 10000;
      const price = Math.round(roundPrice(min + r * (max - min)) * 100);
      const id = `p-${String(++counter).padStart(4, "0")}`;
      let barcode = null;
      if (!kg && (h % 7) !== 0) {
        const catCode = String(catIdx + 10).padStart(3, "0");
        const itemCode = String(counter % 1000000).padStart(6, "0");
        barcode = ean13(`590${catCode}${itemCode}`);
      }
      products.push({
        id,
        name: fullName,
        price,
        vat,
        categoryId: cat.id,
        image: imgs[v]?.file ?? catFallback,
        byWeight: kg,
        unit: kg ? "kg" : "szt",
        barcode,
      });
    }
  });
});

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ categories, products }));
const bytes = fs.statSync(OUT).size;
console.log(`Kategorie: ${categories.length}, produkty: ${products.length}, plik: ${(bytes / 1024).toFixed(0)} kB`);
const noBarcode = products.filter((p) => !p.barcode).length;
const fallback = products.filter((p) => p.image.endsWith(".svg") || p.image === (images[`${p.categoryId}/0`]?.[0]?.file ?? "")).length;
console.log(`Bez kodu kreskowego: ${noBarcode}. Ze zdjęciem zapasowym: ${fallback}.`);
