// Pomocnicze funkcje do kwot, ilości i formatowania.

/** Formatuje kwotę w groszach: 1234 -> "12,34 zł". */
export function fmtPln(grosze: number): string {
  return `${fmtPlnPlain(grosze)} zł`;
}

/** Formatuje kwotę w groszach bez waluty: 1234 -> "12,34". */
export function fmtPlnPlain(grosze: number): string {
  const sign = grosze < 0 ? "-" : "";
  const abs = Math.abs(Math.round(grosze));
  const zl = Math.floor(abs / 100);
  const gr = abs % 100;
  return `${sign}${zl},${String(gr).padStart(2, "0")}`;
}

/** Zamienia wpisaną kwotę (np. "12,50", "12.5", "20") na grosze. Zwraca null dla błędnego wpisu. */
export function parsePln(input: string): number | null {
  const s = input.trim().replace(/\s|zł/gi, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Zamienia wpisaną wagę w kilogramach (np. "0,35") na kilogramy (liczba). */
export function parseWeight(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{0,3})?$/.test(s)) return null;
  const v = Number(s);
  if (!(v > 0) || v > 200) return null;
  return Math.round(v * 1000) / 1000;
}

/** Formatuje ilość: 2 -> "2 szt.", 0.345 -> "0,345 kg". */
export function fmtQty(qty: number, byWeight: boolean): string {
  if (!byWeight) return `${qty} szt.`;
  const rounded = Math.round(qty * 1000) / 1000;
  return `${String(rounded).replace(".", ",")} kg`;
}

/** Formatuje punkty: 15.5 -> "15,50 pkt". */
export function fmtPoints(points: number): string {
  return `${points.toFixed(2).replace(".", ",")} pkt`;
}

/** Punkty (zł) na grosze. */
export function pointsToGrosze(points: number): number {
  return Math.round(points * 100);
}

/** Zaokrągla liczbę do 2 miejsc po przecinku. */
export function round2(n: number): number {
  // Number.EPSILON poprawia typowe przypadki typu 1.005 -> 1.01.
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Formatuje datę i godzinę po polsku, np. "29.12.2026, 14:05". */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
