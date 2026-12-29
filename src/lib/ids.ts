// Generator identyfikatorów.

export function newId(prefix = "id"): string {
  let rnd = "";
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    rnd = crypto.randomUUID().replace(/-/g, "");
  } else {
    rnd = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }
  return `${prefix}_${Date.now().toString(36)}${rnd.slice(0, 10)}`;
}

/** Losowy kod 6-cyfrowy (np. do łączenia skanera z kasą). */
export function sixDigitCode(): string {
  const n = Math.floor(Math.random() * 1000000);
  return String(n).padStart(6, "0");
}

/** Losowy numer identyfikatora klienta (8 cyfr, nie zaczyna się od 0). */
export function customerNumber(): string {
  let s = String(1 + Math.floor(Math.random() * 9));
  for (let i = 0; i < 7; i++) s += String(Math.floor(Math.random() * 10));
  return s;
}
