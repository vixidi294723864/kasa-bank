import { randomUUID } from "node:crypto";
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
      case "staff-list": {
        if (!validIdentifier(input.store)) return reply({ error: "Nieprawidłowy sklep." }, 400);
        const { data, error } = await kasaDb().from("staff")
          .select("id,store_id,name,role,created_at")
          .eq("store_id", input.store).order("created_at");
        if (error) return reply({ error: "Nie udało się pobrać listy pracowników." }, 503);
        return reply({ staff: data });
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
        const store = await kasaDb()
          .from("stores")
          .select("id,name,address,points_percent,paper_width")
          .eq("id", person.store_id)
          .maybeSingle();
        if (store.error || !store.data) throw Error("Brak sklepu.");
        if (person.role !== "owner") return reply({ person, store: store.data });
        const { data, error } = await kasaDb()
          .from("staff")
          .select("id,name,role")
          .eq("store_id", person.store_id)
          .order("name");
        if (error) throw error;
        return reply({ person, store: store.data, staff: data });
      }
      case "manage_staff": {
        if (
          !token ||
          typeof input.create !== "boolean" ||
          typeof input.active !== "boolean" ||
          typeof input.name !== "string" ||
          input.name.length > 100 ||
          !["manager", "seller", "viewer"].includes(input.role)
        )
          return reply({ error: "Sprawdź dane pracownika." }, 400);
        const id = input.create ? "staff_" + randomUUID() : input.staff;
        if (!validIdentifier(id)) return reply({ error: "Wybierz pracownika." }, 400);
        const pin = pinHash(id, input.pin);
        if (!pin) return reply({ error: "Wymagany czterocyfrowy PIN." }, 400);
        const ok = await rpc("kasa_pin_manage_staff", {
          p_token: token,
          p_id: id,
          p_name: input.name,
          p_role: input.role,
          p_pin: pin,
          p_active: input.active,
          p_create: input.create,
        });
        return ok ? reply({ ok: true }) : reply({ error: "Brak uprawnień do zmiany pracownika." }, 403);
      }
      case "store_settings": {
        if (
          !token ||
          typeof input.name !== "string" ||
          input.name.length > 100 ||
          typeof input.address !== "string" ||
          input.address.length > 250 ||
          !Number.isFinite(input.points) ||
          ![58, 80].includes(input.paper)
        )
          return reply({ error: "Sprawdź dane sklepu." }, 400);
        const ok = await rpc("kasa_pin_store_settings", {
          p_token: token,
          p_name: input.name,
          p_address: input.address,
          p_points: input.points,
          p_paper: input.paper,
        });
        return ok ? reply({ ok: true }) : reply({ error: "Brak uprawnień do zmiany sklepu." }, 403);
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
