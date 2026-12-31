import { NextRequest, NextResponse } from "next/server";
import {
  bootstrapAuthorized,
  identity,
  kasaDb,
  kasaPinCookie,
  newSession,
  pinHash,
  requestAllowed,
  rpc,
  sessionHash,
  useOnePin,
  validIdentifier,
} from "@/lib/kasa-pin-server";

function reply(payload: object, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
}

function sessionResponse(token: string) {
  const res = reply({ ok: true });
  res.cookies.set(kasaPinCookie, token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 8 * 3600,
    secure: !process.env.KASA_ORIGIN?.startsWith("http://127.0.0.1:"),
  });
  return res;
}

export async function POST(req: NextRequest) {
  if (!useOnePin) return reply({ error: "Tryb PIN kasy jest wyłączony." }, 404);
  if (!requestAllowed(req)) return reply({ error: "Niedozwolone źródło żądania." }, 403);
  const input = await req.json().catch(() => null);
  if (!input || typeof input !== "object") return reply({ error: "Nieprawidłowe dane." }, 400);
  const token = sessionHash(req);
  try {
    switch (input.action) {
      case "bootstrap": {
        const staff = process.env.KASA_BOOTSTRAP_OWNER_ID;
        if (!validIdentifier(staff) || !bootstrapAuthorized(input.secret))
          return reply({ error: "Brak dostępu." }, 403);
        const pin = pinHash(staff, input.pin);
        if (!pin) return reply({ error: "Wymagany PIN z czterech cyfr." }, 400);
        if (!(await rpc("kasa_pin_bootstrap", { p_staff: staff, p_pin: pin })))
          return reply({ error: "Bootstrap już wykonano." }, 409);
        return reply({ ok: true });
      }
      case "login": {
        if (!validIdentifier(input.staff) || !validIdentifier(input.store))
          return reply({ error: "Nieprawidłowe dane logowania." }, 401);
        const pin = pinHash(input.staff, input.pin);
        if (!pin) return reply({ error: "Nieprawidłowe dane logowania." }, 401);
        const fresh = newSession();
        const result = await rpc("kasa_pin_login", {
          p_staff: input.staff,
          p_store: input.store,
          p_pin: pin,
          p_token: fresh.hash,
        });
        if (result === "limited") return reply({ error: "Za dużo prób. Spróbuj później." }, 429);
        if (result !== "ok") return reply({ error: "Nieprawidłowe dane logowania." }, 401);
        if (token) await rpc("kasa_pin_logout", { p_token: token });
        return sessionResponse(fresh.token);
      }
      case "logout": {
        if (token) await rpc("kasa_pin_logout", { p_token: token });
        const res = reply({ ok: true });
        res.cookies.set(kasaPinCookie, "", { path: "/", httpOnly: true, sameSite: "strict", maxAge: 0 });
        return res;
      }
      case "profile": {
        const person = await identity(req);
        if (!person) return reply({ error: "Zaloguj się PIN-em." }, 401);
        if (person.role !== "owner") return reply({ person });
        const { data, error } = await kasaDb()
          .from("staff")
          .select("id,name,role")
          .eq("store_id", person.store_id)
          .order("name");
        if (error) throw error;
        return reply({ person, staff: data });
      }
      case "issue": {
        if (!token || !validIdentifier(input.staff) || typeof input.active !== "boolean")
          return reply({ error: "Brak dostępu." }, 403);
        const pin = pinHash(input.staff, input.pin);
        if (!pin) return reply({ error: "Wymagany PIN z czterech cyfr." }, 400);
        const ok = await rpc("kasa_pin_issue", {
          p_token: token,
          p_staff: input.staff,
          p_pin: pin,
          p_active: input.active,
        });
        return ok
          ? reply({ ok: true })
          : reply({ error: "Brak uprawnień lub stanowisko wymaga zamknięcia publicznego dostępu do danych." }, 403);
      }
      default:
        return reply({ error: "Nieznana operacja." }, 400);
    }
  } catch {
    return reply({ error: "Usługa logowania jest chwilowo niedostępna." }, 503);
  }
}
