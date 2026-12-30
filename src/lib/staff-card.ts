// Karty menedżerów i właścicieli: kod kreskowy podnoszący uprawnienia na jeden paragon.
// Kody są 9-cyfrowe i zaczynają się od 8 (numery kart klientów mają 8 cyfr, kody produktów 13 cyfr).
import type { Role, Staff } from "./types";

export function isManagerRole(role: Role): boolean {
  return role === "owner" || role === "manager";
}

/** Kod karty pracownika: zapisany w bazie albo stały kod wyliczony z identyfikatora (dla starszych kont). */
export function managerCardCode(s: Pick<Staff, "id" | "cardCode">): string {
  const stored = String(s.cardCode ?? "").replace(/\D/g, "");
  if (stored.length >= 6) return stored;
  let h = 2166136261;
  for (let i = 0; i < s.id.length; i++) {
    h ^= s.id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "8" + String((h >>> 0) % 100000000).padStart(8, "0");
}

/** Nowy, unikalny kod karty menedżera/właściciela. */
export function makeManagerCardCode(existing: Iterable<string>): string {
  const used = new Set(existing);
  for (let i = 0; i < 200; i++) {
    const code = String(800000000 + Math.floor(Math.random() * 100000000));
    if (!used.has(code)) return code;
  }
  return "8" + String(Date.now() % 100000000).padStart(8, "0");
}

/** Lista pracowników z kartami (właściciele i menedżerowie). */
export function staffWithCards(staffList: Staff[]): { staff: Staff; code: string }[] {
  return staffList.filter((s) => isManagerRole(s.role)).map((staff) => ({ staff, code: managerCardCode(staff) }));
}
