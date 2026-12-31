// Punkty integracji kasy z bankiem BankSawrk. Na razie tylko przygotowane, jeszcze nie połączone.
// Bank działa jako osobna aplikacja (folder bank/, adres poniżej) i ma własne tabele bank_* w Supabase.

export const BANK_APP_URL = "https://banksawrk.vercel.app";

/** Konto firmowe sklepu w banku (do wpłat kartą, kodem i płatności podatków). */
export const BANK_STORE_ACCOUNT_NUMBER = "12102000010000000000000505";

export const BANK_INTEGRATION_READY = false;

export const BANK_INTEGRATION_MESSAGE = "Integracja z bankiem nie jest jeszcze włączona. Włączymy ją w następnym kroku.";

/** Miejsce na przyszłe łącze: płatność kartą przez bank (terminal BankSawrk). */
export async function payByBankCardStub(): Promise<never> {
  throw new Error(BANK_INTEGRATION_MESSAGE);
}

/** Miejsce na przyszłe łącze: zlecenie wypłat pracowników z kasy do banku. */
export async function orderBankPayoutsStub(): Promise<never> {
  throw new Error(BANK_INTEGRATION_MESSAGE);
}
