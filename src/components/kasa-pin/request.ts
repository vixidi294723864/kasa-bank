export const pinMode = process.env.NEXT_PUBLIC_KASA_BANK_AUTH_MODE === "pin";
export async function pinRequest<T>(path: "auth" | "admin" | "work" | "sale" | "scan" | "pay" | "overtime" | "catalog" | "promotions", body: object): Promise<T> {
  const response = await fetch("/api/kasa-" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-bank-request": "1" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(Error(typeof result.error === "string" ? result.error : "Operacja nie powiodła się."),{status:response.status});
  return result;
}
