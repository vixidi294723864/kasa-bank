// Zapamiętane parowanie kasy ze skanerem (localStorage), żeby połączenie przetrwało
// zamknięcie okna „Skaner”, odświeżenie strony i ponowne otwarcie /skaner na telefonie.

const KEY_POS_PREFIX = "kasasklep.scan.pos.";
const KEY_PHONE = "kasasklep.scan.phone";

function read(key: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (typeof localStorage === "undefined") return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // brak dostępu do localStorage – ignorujemy
  }
}

export interface PhoneScanSession {
  storeId: string;
  staffId: string;
  code: string;
}

export const scannerPairing = {
  /** Kod parowania zapisany w kasie (dla danego sklepu). */
  getPos(storeId: string): string | null {
    const raw = read(KEY_POS_PREFIX + storeId);
    return raw && /^\d{6}$/.test(raw) ? raw : null;
  },
  setPos(storeId: string, code: string) {
    write(KEY_POS_PREFIX + storeId, code);
  },
  clearPos(storeId: string) {
    write(KEY_POS_PREFIX + storeId, null);
  },

  /** Sesja skanera na telefonie (sklep, pracownik, kod parowania). */
  getPhone(): PhoneScanSession | null {
    const raw = read(KEY_PHONE);
    if (!raw) return null;
    try {
      const v = JSON.parse(raw) as Partial<PhoneScanSession>;
      if (!v.storeId || !v.staffId || !v.code || !/^\d{6}$/.test(v.code)) return null;
      return { storeId: v.storeId, staffId: v.staffId, code: v.code };
    } catch {
      return null;
    }
  },
  setPhone(session: PhoneScanSession) {
    write(KEY_PHONE, JSON.stringify(session));
  },
  clearPhone() {
    write(KEY_PHONE, null);
  },
};
