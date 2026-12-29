// Kody kreskowe: Code 128 (karty lojalnościowe, podglądy) oraz EAN-13 (kody produktów).

// Wzorce szerokości kresek i przerw dla Code 128 (indeks 0–106). Cyfry to szerokości kolejno: kreska, przerwa, ...
export const CODE128_PATTERNS: string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const START_B = 104;
const STOP = 106;

/** Zamienia tekst na ciąg szerokości modułów Code 128B (kreska, przerwa, kreska, ...). */
export function code128Widths(text: string): number[] {
  const clean = text.toUpperCase().replace(/[^\x20-\x7E]/g, "");
  const values = [START_B];
  let checksum = START_B;
  for (let i = 0; i < clean.length; i++) {
    const v = clean.charCodeAt(i) - 32;
    values.push(v);
    checksum += v * (i + 1);
  }
  values.push(checksum % 103);
  values.push(STOP);
  const widths: number[] = [];
  for (const v of values) {
    for (const ch of CODE128_PATTERNS[v]) widths.push(Number(ch));
  }
  return widths;
}

/** Zwraca listę czarnych kresek [x, szerokość] w jednostkach modułu oraz łączną szerokość. */
export function code128Bars(text: string): { bars: { x: number; w: number }[]; modules: number } {
  const widths = code128Widths(text);
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push({ x, w });
    x += w;
  });
  return { bars, modules: x };
}

/** Cyfra kontrolna EAN-13 dla 12 pierwszych cyfr. */
export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** Buduje pełny kod EAN-13 z 12 cyfr. */
export function makeEan13(first12: string): string {
  const c = first12.replace(/\D/g, "").padStart(12, "0").slice(0, 12);
  return c + String(ean13CheckDigit(c));
}

/** Porządkuje zeskanowany kod: usuwa spacje i myślniki. */
export function normalizeScanned(raw: string): string {
  return raw.trim().replace(/[\s-]+/g, "");
}
