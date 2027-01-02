import "server-only";

export class KasaBankUnavailable extends Error {}

export function kasaBankEndpoint(action: "checkout" | "payout-batch" | "cash-settlement" | "cardpay-refund" | "cardpay-info" | "loyalty-status") {
  const key = process.env.BANK_API_KEY ?? "";
  let url: URL;
  try {
    url = new URL(process.env.BANK_APP_URL ?? "");
  } catch {
    throw new KasaBankUnavailable("BankSawrk jest niedostępny w tym środowisku.");
  }
  if (key.length < 32 || url.username || url.password ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "127.0.0.1")) ||
    (process.env.VERCEL_ENV === "preview" && url.hostname === "banksawrk.vercel.app")) {
    throw new KasaBankUnavailable("BankSawrk jest niedostępny w tym środowisku.");
  }
  return { url: new URL("/api/kasa/" + action, url), key };
}
