// Pobiera zdjęcia produktów z Wikimedia Commons (wolne licencje), przycina do 200x200 i zapisuje jako WebP.
// Uruchomienie: npm run images:fetch   (można przerywać i wznawiać – gotowe pliki są pomijane)
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { catalog } from "./catalog/index.mjs";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "images");
const CACHE_DIR = path.join(ROOT, "scripts", ".cache");
const MAP_FILE = path.join(CACHE_DIR, "images.json");
const CREDITS_FILE = path.join(CACHE_DIR, "credits.json");
const UA = "KasaSklepDemo/1.0 (educational school project; https://github.com/; contact: demo@example.com)";
const API = "https://commons.wikimedia.org/w/api.php";
const CONCURRENCY = 2;
const SIZE = 200;
const QUALITY = 70;

const STOP_WORDS = new Set([
  "pack", "bag", "box", "can", "bottle", "jar", "carton", "tube", "roll", "rolls", "tub", "packet",
  "cup", "block", "cone", "pouch", "leaves", "slices", "glass", "rollki", "net", "szt", "small",
  "loose", "frozen", "canned", "raw", "cooked", "smoked", "fresh", "dried", "body", "baby", "cap",
]);
const BAD_WORDS = [
  "poster", "logo", "advert", "map", "diagram", "chart", "drawing", "painting", "illustration",
  "clip art", "clipart", "coat of arms", "stamp", "banknote", "graph", "sticker", "icon", "screenshot",
  "album", "book", "sheet music", "sign", "banner", "graffiti", "mural", "statue", "sculpture",
  "1800", "1850", "1890", "1900", "1910", "1920", "1930", "1940", "1950", "1960", "1970",
  "trademark", "artwork", "series (", "jokes", " dpb", "cover art", "menu", "restaurant", "museum",
  "still life", "oil on", "watercolor", "watercolour", "lithograph", "engraving", "etching", "woodcut",
  "19th", "by ", "after ", "attributed", "portrait", "circa", " ca. ",
  "band", "concert", "festival", "singer", "guitar", "performance", "milk carton kids", "collage",
  "montage", "infographic", "comparison", "wikimedia", "wikipedia", "logo", "banner", "protest",
  "graffiti", "demonstration", "conference", "meeting", "sticker", "flyer", "leaflet", "packshot",
];

function slug(s) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Encoding": "gzip" } });
      if (res.status === 429 || res.status >= 500) {
        await sleep(2500 * (i + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      await sleep(1000 * (i + 1));
    }
  }
  return null;
}

async function searchCommons(query, limit) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: String(limit),
    prop: "imageinfo",
    iiprop: "url|mime|size|extmetadata",
    iiurlwidth: "400",
    iiextmetadatafilter: "LicenseShortName|Artist",
  });
  const data = await fetchJson(`${API}?${params.toString()}`);
  const pages = data?.query?.pages ?? [];
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => {
      const info = p.imageinfo?.[0];
      if (!info) return null;
      return {
        title: p.title.replace(/^File:/, ""),
        mime: info.mime,
        width: info.width,
        height: info.height,
        thumb: info.thumburl || info.url,
        license: info.extmetadata?.LicenseShortName?.value ?? "",
        artist: (info.extmetadata?.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim().slice(0, 80),
      };
    })
    .filter(Boolean);
}

function pickCandidates(results, query, need) {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
  const good = [];
  const rest = [];
  for (const r of results) {
    if (!/^image\/(jpeg|png|webp)$/.test(r.mime)) continue;
    if (r.width < 300 || r.height < 300) continue;
    const ratio = r.width / r.height;
    if (ratio < 0.5 || ratio > 2.2) continue;
    const t = r.title.toLowerCase();
    if (BAD_WORDS.some((b) => t.includes(b))) continue;
    if (tokens.length === 0 || tokens.some((tok) => t.includes(tok))) good.push(r);
    else rest.push(r);
  }
  return [...good, ...rest].slice(0, need);
}

async function downloadImage(url, dest) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await sharp(buf)
    .rotate()
    .resize(SIZE, SIZE, { fit: "cover", position: "attention" })
    .webp({ quality: QUALITY })
    .toFile(dest);
}

function loadJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function saveJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
}

function buildJobs() {
  const jobs = [];
  for (const cat of catalog) {
    cat.items.forEach((it, idx) => {
      const [name, query, , , , opts] = it;
      let need;
      if (opts === "kg") need = cat.kgN ?? 3;
      else if (opts && typeof opts === "object" && opts.n) need = opts.n;
      else need = cat.n;
      jobs.push({ key: `${cat.id}/${idx}`, catId: cat.id, idx, name, query, need, slug: slug(name) });
    });
  }
  return jobs;
}

function simplifyQuery(q) {
  const words = q.split(/\s+/);
  while (words.length > 1 && STOP_WORDS.has(words[words.length - 1].toLowerCase())) words.pop();
  return words.join(" ");
}

async function processJob(job, map, credits) {
  const existing = map[job.key] ?? [];
  const files = [];
  const entries = [];
  // Jeśli część zdjęć już jest (wznowienie), dolicz je.
  for (let k = 0; k < existing.length; k++) {
    const rel = existing[k].file;
    if (fs.existsSync(path.join(ROOT, "public", rel))) {
      files.push(existing[k].file);
      entries.push(existing[k]);
    }
  }
  if (files.length >= job.need) return false;

  const queries = [job.query, simplifyQuery(job.query), `${simplifyQuery(job.query)} food`];
  const seen = new Set(entries.map((e) => e.title));
  for (const q of queries) {
    if (files.length >= job.need) break;
    const results = await searchCommons(q, Math.min(40, job.need * 5 + 8));
    await sleep(500);
    const candidates = pickCandidates(results, simplifyQuery(job.query) || q, job.need * 3);
    for (const c of candidates) {
      if (files.length >= job.need) break;
      if (seen.has(c.title)) continue;
      const k = files.length;
      const rel = `/images/${job.catId}/${job.slug}-${k + 1}.webp`;
      const dest = path.join(ROOT, "public", rel);
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        await downloadImage(c.thumb, dest);
        seen.add(c.title);
        files.push(rel);
        entries.push({ file: rel, title: c.title, license: c.license, artist: c.artist, source: "Wikimedia Commons", page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(c.title)}` });
      } catch (e) {
        // pomiń uszkodzone zdjęcie
      }
    }
  }
  map[job.key] = entries;
  credits.push(...entries.map((e) => ({ ...e, product: job.name })));
  return true;
}

async function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const map = loadJson(MAP_FILE, {});
  const jobs = buildJobs();
  const only = process.argv[2] ? new Set(process.argv[2].split(",")) : null;
  const todo = jobs.filter((j) => !only || only.has(j.catId));
  // Przy ręcznym wskazaniu kategorii pobieramy jej zdjęcia od nowa.
  if (only) for (const j of todo) delete map[j.key];
  let done = 0;
  let next = 0;
  const credits = [];

  async function worker() {
    while (next < todo.length) {
      const job = todo[next++];
      try {
        const changed = await processJob(job, map, credits);
        if (changed) saveJson(MAP_FILE, map);
      } catch (e) {
        console.error(`! ${job.key} ${job.name}: ${e.message}`);
      }
      done++;
      if (done % 10 === 0) console.log(`[${done}/${todo.length}] ${job.catId} – ostatnio: ${job.name}`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  saveJson(MAP_FILE, map);
  const allCredits = loadJson(CREDITS_FILE, []);
  const known = new Set(allCredits.map((c) => c.file));
  for (const c of credits) if (!known.has(c.file)) allCredits.push(c);
  saveJson(CREDITS_FILE, allCredits);

  let missing = 0;
  for (const j of todo) if ((map[j.key] ?? []).length < j.need) missing++;
  console.log(`Gotowe. Pozycji bez kompletu zdjęć: ${missing}. Mapa: ${MAP_FILE}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
