import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

export const kasaPinCookie = "kasa-pin-session";
export const useOnePin = process.env.KASA_BANK_AUTH_MODE === "pin";
export type KasaIdentity = { staff_id: string; store_id: string; role: "owner" | "manager" | "seller" | "viewer" };

export function kasaDb() {
  const url = process.env.KASA_SUPABASE_URL;
  const key = process.env.KASA_SUPABASE_SERVICE_KEY;
  if (!url || !key || (process.env.VERCEL_ENV === "preview" && url.includes("abusaimjedrkcxfcocuq"))) {
    throw new Error("Brak izolowanej konfiguracji kasy.");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export class KasaStorageError extends Error {}

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await kasaDb().rpc(name, args);
  if (error) throw new KasaStorageError("Usługa danych jest niedostępna.");
  return data as T;
}

export function requestAllowed(req: NextRequest) {
  const origin = process.env.KASA_ORIGIN;
  return (
    !!origin &&
    req.headers.get("x-bank-request") === "1" &&
    !["cross-site", "same-site"].includes(req.headers.get("sec-fetch-site") ?? "") &&
    (req.method !== "POST" ||
      (req.headers.get("origin") === origin && req.headers.get("content-type")?.split(";")[0] === "application/json"))
  );
}

export function validIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_:-]{1,100}$/.test(value);
}

export function pinHash(staffId: string, pin: unknown) {
  const secret = process.env.KASA_PIN_SECRET;
  if (!secret || secret.length < 32) throw new Error("Brak klucza PIN.");
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) return null;
  return createHmac("sha256", secret)
    .update(JSON.stringify([staffId, pin]))
    .digest("hex");
}

export function bootstrapAuthorized(supplied: unknown) {
  const secret = process.env.KASA_BOOTSTRAP_SECRET;
  if (!secret || secret.length < 32 || typeof supplied !== "string") return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(supplied), digest(secret));
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newSession() {
  const token = randomBytes(32).toString("hex");
  return { token, hash: digest(token) };
}

export function sessionHash(req: NextRequest) {
  const token = req.cookies.get(kasaPinCookie)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

export async function identity(req: NextRequest) {
  const hash = sessionHash(req);
  if (!hash) return undefined;
  return (await rpc<KasaIdentity[]>("kasa_pin_session", { p_token: hash }))[0];
}
