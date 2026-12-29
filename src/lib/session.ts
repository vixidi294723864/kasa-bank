// Sesje użytkowników trzymane w sessionStorage (osobno dla każdej karty przeglądarki).
import type { Staff, Store } from "./types";

const KEY_ADMIN = "kasasklep.admin";
const KEY_STORE = "kasasklep.store";
const KEY_STAFF = "kasasklep.staff";

function safeGet(key: string): string | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string | null) {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // brak dostępu do sessionStorage – ignorujemy
  }
}

export const adminSession = {
  get: () => safeGet(KEY_ADMIN) === "1",
  set: () => safeSet(KEY_ADMIN, "1"),
  clear: () => safeSet(KEY_ADMIN, null),
};

export const storeSession = {
  get: () => safeGet(KEY_STORE),
  set: (store: Store) => safeSet(KEY_STORE, store.id),
  clear: () => {
    safeSet(KEY_STORE, null);
    safeSet(KEY_STAFF, null);
  },
};

export const staffSession = {
  get: (storeId: string) => safeGet(`${KEY_STAFF}.${storeId}`),
  set: (storeId: string, staff: Staff) => safeSet(`${KEY_STAFF}.${storeId}`, staff.id),
  clear: (storeId: string) => safeSet(`${KEY_STAFF}.${storeId}`, null),
};
