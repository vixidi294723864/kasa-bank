// Ręczny test w przeglądarce (Playwright, Chromium headless). Uruchomienie: node scripts/e2e-check.mjs
// Wymaga działającego serwera: npm run build && npm start (port 3000).
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = "e2e-shots";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, locale: "pl-PL" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});

const step = async (name) => console.log(`— ${name}`);
const shot = async (name, p = page) => p.screenshot({ path: `${OUT}/${name}.png` });

// 1. Strona główna
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await shot("01-home");

// 2. Logowanie sklepu
await page.goto(BASE + "/sklep", { waitUntil: "networkidle" });
await page.getByPlaceholder("np. demo").fill("demo");
await page.getByPlaceholder("••••••••").fill("sklep123");
await page.getByRole("button", { name: /Zaloguj się/ }).click();
await page.getByText("Kto pracuje na kasie?").waitFor();
await shot("02-pin");

// 3. PIN właściciela 0000
await page.getByRole("button", { name: "Anna Kowalska" }).click();
for (const d of ["0", "0", "0", "0"]) await page.getByRole("button", { name: d, exact: true }).click();
await page.getByText("Kafelki").waitFor({ timeout: 1500 }).catch(() => {});
await page.getByRole("button", { name: /Skaner/ }).waitFor({ timeout: 30000 });
step("kasa otwarta");
await page.waitForTimeout(1200);
await shot("03-kasa");

// 4. Dodawanie produktów z kafelków
const tiles = page.locator("main section .grid button");
await tiles.nth(0).click();
await tiles.nth(0).click(); // druga sztuka tego samego produktu
await tiles.nth(1).click();
await page.waitForTimeout(300);
const cartText1 = await page.locator("aside").innerText();
step("koszyk po kliknięciach: " + cartText1.replace(/\s+/g, " ").slice(0, 200));

// 5. Wiele sztuk: ×3
await page.getByRole("button", { name: "×3" }).click();
await tiles.nth(2).click();
await page.getByRole("button", { name: "×1", exact: true }).click();

// 6. Produkt na wagę
await page.locator("main section").getByRole("button", { name: /Owoce i warzywa/ }).click();
await page.locator("main section button", { hasText: "na wagę" }).first().waitFor();
const weightTile = page.locator("main section button", { hasText: "na wagę" }).first();
await weightTile.click();
await page.getByPlaceholder("np. 0,35").fill("0,5");
await page.getByRole("button", { name: /Dodaj do paragonu/ }).click();
await page.waitForTimeout(300);
await shot("04-koszyk");

// 7. Klient
await page.locator("aside").getByRole("button", { name: /Dodaj klienta/ }).click();
await page.getByPlaceholder("Numer identyfikatora (ciąg cyfr)").fill("12345678");
await page.getByRole("button", { name: "Dodaj", exact: true }).click();
await page.waitForTimeout(300);

// 8. Rabat sklepu
await page.locator("aside").getByRole("button", { name: /Rabaty/ }).click();
await page.getByRole("button", { name: /Karta lojalnościowa -10%/ }).click();
await shot("05-rabaty");
await page.keyboard.press("Escape");

// 9. Płatność gotówką z użyciem punktów
await page.locator("aside").getByRole("button", { name: /Do płatności/ }).click();
await page.getByText("Sposób płatności").waitFor();
await page.getByPlaceholder("0").fill("5");
await page.getByRole("button", { name: /Gotówka/ }).first().click();
await shot("06-platnosc");
const quick = page.getByRole("button", { name: /50,00 zł/ }).first();
if (await quick.count()) await quick.click();
else await page.getByPlaceholder("np. 50,00").fill("100");
await shot("07-gotowka");
await page.getByRole("button", { name: /Zapłacone gotówką/ }).click();
await page.getByText("Zapłacono! Paragon gotowy").waitFor({ timeout: 10000 });
await page.waitForTimeout(400);
await shot("08-paragon");
// Sprawdzenie wydruku: podmieniamy window.print, żeby zobaczyć, że przycisk drukuje obszar #print-area.
await page.evaluate(() => {
  window.__printed = 0;
  window.print = () => {
    window.__printed += 1;
  };
});
await page.getByRole("button", { name: /Drukuj paragon/ }).first().click();
const printInfo = await page.evaluate(() => {
  const el = document.getElementById("print-area");
  return { printed: window.__printed, chars: el ? (el.innerText || "").length : 0, width: el ? getComputedStyle(el).getPropertyValue("--paper-width") : "" };
});
step("wydruk: wywołań print=" + printInfo.printed + ", znaków w obszarze wydruku=" + printInfo.chars + ", papier=" + printInfo.width);
const receiptText = await page.locator('[role="dialog"]').innerText();
fs.writeFileSync(`${OUT}/paragon.txt`, receiptText);
step("paragon zapisany, długość opisu: " + receiptText.length);
await page.locator('[role="dialog"]').getByRole("button", { name: "Gotowe" }).click();

// 10. Skaner: odczyt kodu z kasy i połączenie z telefonu
await page.getByRole("button", { name: /Skaner/ }).click();
await page.getByText("Wpisz ten kod na telefonie").waitFor();
const codeDigits = await page.locator('[role="dialog"] .bg-white\\/10').allInnerTexts();
const code = codeDigits.join("").replace(/\D/g, "");
step("kod skanera: " + code);

const phone = await ctx.newPage();
await phone.setViewportSize({ width: 390, height: 844 });
phone.on("pageerror", (e) => errors.push(`phone pageerror: ${e.message}`));
await phone.goto(BASE + "/skaner", { waitUntil: "networkidle" });
await phone.getByPlaceholder("np. demo").fill("demo");
await phone.getByPlaceholder("••••••••").fill("sklep123");
await phone.getByRole("button", { name: /Dalej/ }).click();
await phone.getByRole("button", { name: "Kasia Wiśniewska" }).click();
for (const d of ["2", "2", "2", "2"]) await phone.getByRole("button", { name: d, exact: true }).click();
await phone.getByPlaceholder("000000").waitFor();
await shot("09-skaner-kod", phone);
await phone.getByPlaceholder("000000").fill(code);
await phone.getByRole("button", { name: /Połącz/ }).click();
await phone.getByText("Połączono z kasą").waitFor({ timeout: 12000 });
await page.getByText("Telefon podłączony").waitFor({ timeout: 5000 });
step("telefon połączony z kasą");
// Zamykamy okno skanera – połączenie ma zostać (zielona kropka przy ikonce skanera).
await page.locator('[role="dialog"]').getByRole("button", { name: /Zamknij okno/ }).click();
await page.waitForTimeout(300);
await page.locator('main section span[aria-label="Skaner połączony"]').waitFor({ timeout: 5000 });
step("okno zamknięte, skaner dalej połączony");

// skan produktu z bazy (pierwszy kod kreskowy z katalogu)
const cat = JSON.parse(fs.readFileSync("src/data/seed-catalog.json", "utf8"));
const scanned = cat.products.find((p) => p.barcode);
const beforeScan = await page.locator("aside").innerText();
await phone.getByPlaceholder("Wpisz cyfry kodu kreskowego").fill(scanned.barcode);
await phone.getByRole("button", { name: /Wyślij/ }).click();
await phone.waitForTimeout(1200);
const afterScan = await page.locator("aside").innerText();
const phoneLog1 = await phone.locator("main ul").innerText().catch(() => "");
step("skan produktu " + scanned.name + " (" + scanned.barcode + "): " + (afterScan.includes(scanned.name) ? "dodany do koszyka" : "BRAK ZMIANY") + " | telefon: " + phoneLog1.replace(/\s+/g, " ").slice(0, 120));
await shot("10-skaner-polaczony", phone);

// skan karty klienta
await phone.getByPlaceholder("Wpisz cyfry kodu kreskowego").fill("23456781");
await phone.getByRole("button", { name: /Wyślij/ }).click();
await phone.waitForTimeout(700);
const afterCard = await page.locator("aside").innerText();
step("skan karty klienta: " + (afterCard.includes("Maria") ? "klient dodany" : "BRAK KLIENTA"));
await shot("11-kasa-po-skanie");

// wiele sztuk z telefonu: ×3, potem skan
await phone.getByRole("button", { name: "×3" }).click();
await phone.getByPlaceholder("Wpisz cyfry kodu kreskowego").fill(scanned.barcode);
await phone.getByRole("button", { name: /Wyślij/ }).click();
await phone.waitForTimeout(700);
await shot("12-skaner-wiele-sztuk", phone);
const afterMulti = await page.locator("aside").innerText();
fs.writeFileSync(`${OUT}/koszyk-po-skanach.txt`, afterMulti);
step("koszyk po skanach: " + afterMulti.replace(/\s+/g, " ").slice(0, 300));

await page.getByRole("button", { name: /Skaner/ }).click();
await page.locator('[role="dialog"]').getByRole("button", { name: "Odłącz", exact: true }).click();
await phone.getByPlaceholder("000000").waitFor({ timeout: 6000 });
await phone.close();

// 11. Zakładki: raporty, zwroty, produkty, klienci, pracownicy, karty, ustawienia, historia
for (const [tab, file] of [
  ["Raporty", "13-raporty"],
  ["Zwroty", "14-zwroty"],
  ["Produkty", "15-produkty"],
  ["Klienci", "16-klienci"],
  ["Pracownicy", "17-pracownicy"],
  ["Karty lojalnościowe", "18-karty"],
  ["Ustawienia", "19-ustawienia"],
  ["Paragony", "20-paragony"],
]) {
  await page.getByRole("navigation").getByRole("button", { name: tab }).click();
  await page.waitForTimeout(700);
  await shot(file);
}

// 11b. Karty lojalnościowe: pobranie pliku Word z arkuszem wszystkich klientów
await page.getByRole("navigation").getByRole("button", { name: "Karty lojalnościowe" }).click();
await page.waitForTimeout(500);
const [docxDownload] = await Promise.all([
  page.waitForEvent("download", { timeout: 30000 }),
  page.getByRole("button", { name: /Arkusz wszystkich klientów/ }).click(),
]);
await docxDownload.saveAs(`${OUT}/karty.docx`);
step("pobrano plik Word: " + docxDownload.suggestedFilename());

// 12. Zwrot w punktach: wyszukanie po numerze paragonu i zwrot 1 pozycji
await page.getByRole("navigation").getByRole("button", { name: "Zwroty" }).click();
await page.getByPlaceholder(/np. 0042/).fill("1");
await page.getByRole("button", { name: /Znajdź paragon/ }).click();
await page.waitForTimeout(500);
const hasReceipt = await page.getByText(/Paragon nr/).count();
step("zwrot: znaleziono paragon po numerze = " + (hasReceipt > 0));
if (hasReceipt > 0) {
  await page.getByRole("button", { name: /Zaznacz wszystko do zwrotu/ }).click();
  await page.waitForTimeout(300);
  await shot("21-zwrot-wybor");
  const methodPoints = await page.getByRole("button", { name: /Punkty na konto/ }).isEnabled();
  step("zwrot w punktach dostępny: " + methodPoints);
  await page.getByRole("button", { name: /Wykonaj zwrot/ }).click();
  await page.waitForTimeout(800);
  await shot("22-zwrot-zapisany");
  step("zwrot zapisany: " + (await page.getByText(/Zwrócono/).count()));
}

// 13. Panel administratora
const admin = await ctx.newPage();
admin.on("pageerror", (e) => errors.push(`admin pageerror: ${e.message}`));
await admin.setViewportSize({ width: 1180, height: 820 });
await admin.goto(BASE + "/admin", { waitUntil: "networkidle" });
await admin.getByPlaceholder("admin").fill("admin");
await admin.getByPlaceholder("••••••••").fill("admin123");
await admin.getByRole("button", { name: /Zaloguj się/ }).click();
await admin.getByText("Sklepy w systemie").waitFor();
await admin.waitForTimeout(500);
await admin.screenshot({ path: `${OUT}/23-admin.png` });
step("panel administratora OK, sklepów: " + (await admin.locator("dl").count()));

fs.writeFileSync(`${OUT}/errors.txt`, errors.join("\n"));
step("błędy konsoli: " + errors.length);
if (errors.length) console.log(errors.slice(0, 15).join("\n"));
await browser.close();
