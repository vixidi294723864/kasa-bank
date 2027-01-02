// Klient bezpiecznej finalizacji sprzedaży w kasie (/api/kasa-sale).
export class KasaSaleError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function postKasaSale<T>(body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/kasa-sale", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-bank-request": "1" },
      cache: "no-store",
      body: JSON.stringify(body),
    });
  } catch {
    throw new KasaSaleError("Nie udało się połączyć z usługą kasy. Sprawdź wynik i ponów tę samą operację.", 0);
  }
  let data: { error?: string } & T;
  try {
    data = (await response.json()) as { error?: string } & T;
  } catch {
    throw new KasaSaleError("Usługa kasy odpowiedziała niepoprawnie. Sprawdź wynik i ponów tę samą operację.", response.status);
  }
  if (!response.ok || !data || data.error) {
    throw new KasaSaleError(data?.error ?? "Nie udało się zapisać sprzedaży.", response.status);
  }
  return data;
}
