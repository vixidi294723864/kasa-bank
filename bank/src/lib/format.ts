/** Formatowanie kwot i dat (zł = grosze / 100). */
export function fmtPln(grosze: number): string {
  const v = Math.round(Number(grosze) || 0);
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  const zl = Math.floor(abs / 100);
  const gr = String(abs % 100).padStart(2, "0");
  const zlStr = String(zl).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${zlStr},${gr} zł`;
}

export function fmtCur(grosze: number, currency?: string): string {
  if (!currency || currency === "PLN") return fmtPln(grosze);
  const v = Math.round(Number(grosze) || 0);
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  const zl = Math.floor(abs / 100);
  const gr = String(abs % 100).padStart(2, "0");
  const zlStr = String(zl).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${zlStr},${gr} ${currency}`;
}

export function parsePln(text: string): number | null {
  const s = String(text ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!s || !/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${fmtDate(iso)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function groupNumber(num: string): string {
  return String(num).replace(/\s/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}
