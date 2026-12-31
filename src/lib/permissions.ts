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

/* ------------------------------ zmiana, praca, płace ------------------------------ */

export const WORK_MANAGE_MESSAGE = "Tylko menedżer lub właściciel może otwierać i zamykać zmianę oraz oddawać raport.";
export const WORK_REVIEW_MESSAGE = "Tylko właściciel może zatwierdzić albo odrzucić raport zmiany.";
export const WORK_OPERATE_MESSAGE = "Brak uprawnień do pracy na zmianie.";
export const PAY_EDIT_MESSAGE = "Tylko właściciel może zmieniać stawki, premie i ustawienia pracy.";
export const PAY_VIEW_MESSAGE = "Nie masz uprawnień do podglądu tej części płac.";
export const PAYOUT_MESSAGE = "Wypłaty widzi tylko właściciel i menedżer.";
export const OWNER_NO_PAY_MESSAGE = "Właściciel nie ma płacy – nie jest na listach wypłat ani stawek.";
export const OVERTIME_MANAGE_MESSAGE = "Tylko menedżer lub właściciel może zlecać nadgodziny.";

/** Kto może rozpocząć/kończyć pracę i brać przerwy (menedżer, sprzedawca). Właściciel nie ma płacy i nie musi zaczynać pracy. */
export function canTrackWork(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "manager" || staff?.role === "seller";
}

/** Kto może pracować na zmianie (właściciel też jest obsługiwany: kasa działa bez startu pracy). */
export function canOperateWork(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner" || staff?.role === "manager" || staff?.role === "seller";
}

/** Kto może otworzyć/zamknąć zmianę i oddać raport (właściciel, menedżer). */
export function canManageShift(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner" || staff?.role === "manager";
}

/** Kto zatwierdza/odrzuca raport zmiany (tylko właściciel). */
export function canReviewShiftReport(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner";
}

/** Kto widzi zakładkę „Płace” z ustawieniami stawek (właściciel – edycja, menedżer – tylko odczyt). */
export function canOpenPlace(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner" || staff?.role === "manager";
}

/** Kto widzi zakładkę „Wypłaty” (właściciel i menedżer). */
export function canOpenPayouts(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner" || staff?.role === "manager";
}

/** Czy dana osoba widzi stawkę danej roli: właściciel wszystkie; menedżer kasjerów i menedżerów (swoją); sprzedawca kasjerów. */
export function canViewRoleRate(actor: Pick<Staff, "role"> | null | undefined, role: Staff["role"]): boolean {
  if (actor?.role === "owner") return true;
  if (role === "owner" || role === "viewer") return false;
  if (actor?.role === "manager") return role === "seller" || role === "manager";
  if (actor?.role === "seller") return role === "seller";
  return false;
}

/** Listę premii, dodatków i kar (opisy i kwoty pozycji) widzi tylko właściciel. */
export function canViewBonusList(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner";
}

/** Kto może zlecać nadgodziny (właściciel, menedżer). */
export function canManageOvertime(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner" || staff?.role === "manager";
}

/** Stawki, premie i ustawienia pracy zmienia tylko właściciel. */
export function canEditPay(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return staff?.role === "owner";
}

/**
 * Czy dana osoba widzi wiersz płac pracownika `target`:
 * - właściciel: wszystkich,
 * - menedżer: pracowników (sprzedawców) oraz swój własny wiersz (płace innych menedżerów i właściciela tylko właściciel),
 * - sprzedawca: tylko siebie.
 */
export function canViewPayRow(
  actor: Pick<Staff, "id" | "role"> | null | undefined,
  target: Pick<Staff, "id" | "role"> | null | undefined,
): boolean {
  if (!actor || !target) return false;
  if (actor.role === "owner") return true;
  if (actor.role === "manager") {
    if (target.id === actor.id) return true;
    return target.role === "seller";
  }
  if (actor.role === "seller") return target.id === actor.id;
  return false;
}

/** Czy dana osoba widzi raporty zmiany (właściciel, menedżer). */
export function canViewReports(staff: Pick<Staff, "role"> | null | undefined): boolean {
  return canManageShift(staff);
}

export function assertCanOperateWork(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canOperateWork(staff)) throw new Error(WORK_OPERATE_MESSAGE);
}

export function assertCanManageShift(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canManageShift(staff)) throw new Error(WORK_MANAGE_MESSAGE);
}

export function assertCanReviewShiftReport(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canReviewShiftReport(staff)) throw new Error(WORK_REVIEW_MESSAGE);
}

export function assertCanEditPay(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canEditPay(staff)) throw new Error(PAY_EDIT_MESSAGE);
}

export function assertCanOpenPayouts(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canOpenPayouts(staff)) throw new Error(PAYOUT_MESSAGE);
}

export function assertCanManageOvertime(staff: Pick<Staff, "role"> | null | undefined): void {
  if (!canManageOvertime(staff)) throw new Error(OVERTIME_MANAGE_MESSAGE);
}

export function assertCanViewPayRow(
  actor: Pick<Staff, "id" | "role"> | null | undefined,
  target: Pick<Staff, "id" | "role"> | null | undefined,
): void {
  if (!canViewPayRow(actor, target)) throw new Error(PAY_VIEW_MESSAGE);
}
