import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { kasaDb, requestAllowed, rpc, useOnePin, validIdentifier } from "@/lib/kasa-pin-server";

const cookie = "kasa-admin-session";
const lifetime = 30 * 60;
const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
function equal(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(req: NextRequest) {
  if (!useOnePin) return reply({ error: "Tryb PIN jest wyłączony." }, 404);
  if (!requestAllowed(req)) return reply({ error: "Niedozwolone źródło żądania." }, 403);
  const input = await req.json().catch(() => null);
  const secret = process.env.KASA_SYSTEM_ADMIN_SECRET;
  if (!secret || secret.length < 32) return reply({ error: "Panel niedostępny." }, 503);
  const sign = (value: string) =>
    createHmac("sha256", secret)
      .update("system-admin:" + value)
      .digest("hex");
  const options = {
    path: "/api/kasa-admin",
    httpOnly: true,
    sameSite: "strict" as const,
    secure: !process.env.KASA_ORIGIN?.startsWith("http://127.0.0.1:"),
  };
  if (input?.action === "login") {
    if (typeof input.secret !== "string" || input.secret.length > 256 || !equal(sign(input.secret), sign(secret)))
      return reply({ error: "Brak dostępu administracyjnego." }, 401);
    const expires = String(Date.now() + lifetime * 1000);
    const res = reply({ ok: true });
    res.cookies.set(cookie, expires + "." + sign(expires), { ...options, maxAge: lifetime });
    return res;
  }
  if (input?.action === "logout") {
    const res = reply({ ok: true });
    res.cookies.set(cookie, "", { ...options, maxAge: 0 });
    return res;
  }
  const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(req.cookies.get(cookie)?.value ?? "");
  if (!match || Number(match[1]) <= Date.now() || !equal(match[2], sign(match[1])))
    return reply({ error: "Zaloguj się do panelu systemowego." }, 401);
  try {
    if (!(await rpc("kasa_pin_management_ready")))
      return reply({ error: "Najpierw zamknij publiczny dostęp do danych administracyjnych." }, 503);
    if (input?.action === "stores") {
      const { data, error } = await kasaDb().from("stores").select("id,name,blocked").order("name");
      if (error) throw error;
      return reply({ stores: data });
    }
    if (input?.action === "block" && validIdentifier(input.store) && typeof input.blocked === "boolean") {
      const { data, error } = await kasaDb()
        .from("stores")
        .update({ blocked: input.blocked })
        .eq("id", input.store)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      return data ? reply({ ok: true }) : reply({ error: "Nie znaleziono sklepu." }, 404);
    }
    return reply({ error: "Nieznana operacja." }, 400);
  } catch {
    return reply({ error: "Panel chwilowo niedostępny." }, 503);
  }
}
