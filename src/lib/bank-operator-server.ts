import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

type Role = "seller" | "manager" | "owner";
export const operatorCookie = "kasa-bank-operator";

function roleFor(id: string): Role | undefined {
  try {
    const entries = JSON.parse(process.env.BANK_OPERATORS_JSON || "{}");
    const role = /^[a-f0-9]{64}$/.test(id) ? entries[id] : undefined;
    return role === "seller" || role === "manager" || role === "owner" ? role : undefined;
  } catch {
    return undefined;
  }
}

function sign(message: string) {
  const key = process.env.BANK_OPERATOR_SESSION_SECRET;
  if (!key || key.length < 32) return null;
  return createHmac("sha256", key).update(message).digest("hex");
}

export function openOperatorSession(code: unknown, now = Date.now()) {
  if (typeof code !== "string" || !/^[a-f0-9]{64}$/i.test(code)) return null;
  const id = createHash("sha256").update(code).digest("hex");
  const role = roleFor(id);
  if (!role) return null;
  const message = id + "." + (now + 30 * 60000);
  const signature = sign(message);
  return signature ? message + "." + signature : null;
}

export function operatorRole(session: string, now = Date.now()) {
  const match = /^([a-f0-9]{64})\.(\d{13})\.([a-f0-9]{64})$/.exec(session);
  if (!match || Number(match[2]) <= now) return undefined;
  const expected = sign(match[1] + "." + match[2]);
  if (!expected || !timingSafeEqual(Buffer.from(match[3]), Buffer.from(expected))) return undefined;
  return roleFor(match[1]);
}
