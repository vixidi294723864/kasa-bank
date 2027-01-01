import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

function pepper() {
  const secret = process.env.BANK_CREDENTIAL_SECRET;
  if (!secret || secret.length < 32) throw new Error("Brak konfiguracji poświadczeń.");
  return secret;
}

export function pinDigest(pin: string) {
  return "pin1:" + createHmac("sha256", pepper()).update(pin).digest("hex");
}

function equal(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyPin(stored: string, pin: string) {
  return (
    /^\d{4}$/.test(pin) && typeof stored === "string" && stored.startsWith("pin1:") && equal(stored, pinDigest(pin))
  );
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return (
    "scrypt1:" + salt + ":" + scryptSync(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 }).toString("hex")
  );
}

export function verifyPassword(stored: string, password: string) {
  const [, salt, digest] = /^scrypt1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(stored) ?? [];
  return (
    !!salt &&
    password.length <= 256 &&
    equal(digest, scryptSync(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 }).toString("hex"))
  );
}
