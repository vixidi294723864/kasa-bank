// Uprawnienia do automatu promocji i kuponów.
// Właściciel: pełny podgląd i edycja. Menedżer: podgląd (tylko odczyt). Sprzedawca i podgląd raportów: brak dostępu.
import type { Staff } from "./types";

export const OWNER_ONLY_MESSAGE =
  "Tylko właściciel może edytować i zarządzać ustawieniami, promocjami systemowymi i kuponami.";

export function canManageAutomation(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner";
}

export function canViewAutomation(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner" || staff?.role === "manager";
}

/** Strażnik warstwy danych: rzuca błąd, gdy osoba nie jest właścicielem. */
export function assertCanManageAutomation(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canManageAutomation(staff)) throw new Error(OWNER_ONLY_MESSAGE);
}
