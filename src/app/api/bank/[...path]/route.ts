import { loadWork } from "@/lib/kasa-work-server";
import { kasaDb, identity, rpc, useOnePin, requestAllowed, sessionHash } from "@/lib/kasa-pin-server";
import { openOperatorSession, operatorRole, operatorCookie } from "@/lib/bank-operator-server";
// Przekaźnik kasy do API banku (BankSawrk). Klucz BANK_API_KEY zostaje na serwerze (nie w przeglądarce).
// Zmienne środowiskowe: BANK_APP_URL, BANK_API_KEY.
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BANK_URL = (process.env.BANK_APP_URL || "").replace(/\/+$/, "");

async function forward(req: NextRequest, path: string[]) {
  const action = path.length === 1 ? path[0] : "";
  const origin = process.env.KASA_ORIGIN || req.nextUrl.origin;
  if (
    req.headers.get("x-bank-request") !== "1" ||
    (req.method === "POST" && req.headers.get("origin") !== origin) ||
    ["cross-site", "same-site"].includes(req.headers.get("sec-fetch-site") ?? "")
  ) {
    return NextResponse.json({ ok: false, error: "Niedozwolone źródło żądania." }, { status: 403 });
  }
  if (req.method === "POST" && action === "session") {
    if (useOnePin) return NextResponse.json({ ok: false, error: "Zaloguj się nowym PIN-em kasy." }, { status: 404 });
    const input = await req.json().catch(() => null);
    const ticket = openOperatorSession(input?.code);
    if (!ticket) return NextResponse.json({ ok: false, error: "Nieprawidłowy kod operatora." }, { status: 401 });
    const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(operatorCookie, ticket, {
      httpOnly: true,
      secure: !origin.startsWith("http://127.0.0.1:"),
      sameSite: "strict",
      maxAge: 1800,
      path: "/api/bank",
    });
    return res;
  }
  if (req.method === "POST" && action === "logout") {
    const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(operatorCookie, "", { maxAge: 0, path: "/api/bank", httpOnly: true, sameSite: "strict" });
    return res;
  }
  const key = process.env.BANK_API_KEY || "";
  if (
    key.length < 32 ||
    !BANK_URL ||
    (process.env.VERCEL_ENV === "preview" && BANK_URL.includes("banksawrk.vercel.app"))
  ) {
    return NextResponse.json(
      { ok: false, error: "Brak klucza BANK_API_KEY w kasie (ustaw zmienną środowiskową)." },
      { status: 500 },
    );
  }
  const allowed = req.method === "GET" ? ["ping", "payouts", "taxes", "company-balance", "cash-settlement"] : ["pay", "payouts", "taxes", "cash-settlement", "loyalty-verify", "loyalty-link", "loyalty-unlink", "loyalty-charge", "loyalty-refund", "loyalty-status"];
  if (path.length !== 1 || !allowed.includes(action)) {
    return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
  }
  const scopedLoyalty = action === "loyalty-link" || action === "loyalty-status";
  let scopedBody: string | undefined;
  let role: string | undefined;
  if (useOnePin) {
    if (!requestAllowed(req)) return NextResponse.json({ ok: false }, { status: 403 });
    try {
      const person = await identity(req);
      if (!person) return NextResponse.json({ ok: false, error: "Zaloguj się PIN-em kasy." }, { status: 401 });
      if (
        person.store_id !== process.env.KASA_BANK_STORE_ID ||
        person.role === "viewer" ||
        (person.role === "seller" && action !== "pay" && action !== "ping" && !scopedLoyalty)
      ) {
        return NextResponse.json(
          { ok: false, error: "Brak dostępu do banku dla tej roli lub sklepu." },
          { status: 403 },
        );
      }
      if (!(await rpc("kasa_pin_ready"))) {
        return NextResponse.json(
          { ok: false, error: "Integracja oczekuje na zamknięcie publicznego dostępu do danych kasy." },
          { status: 503 },
        );
      }
      if ((action === "pay" || scopedLoyalty || person.role === "manager") && action !== "ping") {
        const work = await loadWork(sessionHash(req)!);
        if (!work || !(await work.status()).maySell) {
          return NextResponse.json({ ok: false, error: "Najpierw sprawdź zmianę i status pracy." }, { status: 403 });
        }
      }
      if (scopedLoyalty) {
        const input = await req.json().catch(() => null);
        const number = input?.loyaltyCardNumber;
        if (typeof number !== "string" || !/^\d{1,40}$/.test(number)) {
          return NextResponse.json({ ok: false, error: "Podaj numer karty klienta sklepu." }, { status: 400 });
        }
        const { data, error } = await kasaDb().from("customers").select("id")
          .eq("store_id", person.store_id).eq("number", number).maybeSingle();
        if (error) throw error;
        if (!data) return NextResponse.json({ ok: false, error: "Brak klienta w tym sklepie." }, { status: 404 });
        scopedBody = JSON.stringify({
          loyaltyCardNumber: number, storeId: person.store_id,
          ...(action === "loyalty-link" ? { cardNumber: input.cardNumber, barcode: input.barcode, pin: input.pin, managerId: person.staff_id } : {}),
        });
      }
      role = person.role;
    } catch {
      return NextResponse.json({ ok: false, error: "Usługa logowania jest niedostępna." }, { status: 503 });
    }
  } else {
    role = operatorRole(req.cookies.get(operatorCookie)?.value ?? "");
  }
  if (!role) return NextResponse.json({ ok: false, error: "Zaloguj operatora bankowego." }, { status: 401 });
  if (role === "seller" && action !== "pay" && action !== "ping" && scopedBody === undefined) {
    return NextResponse.json({ ok: false, error: "Brak uprawnień operatora bankowego." }, { status: 403 });
  }
  const url = `${BANK_URL}/api/kasa/${action}`;
  try {
    const init: RequestInit = {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "x-bank-key": key,
        "idempotency-key": req.headers.get("idempotency-key") ?? "",
      },
      cache: "no-store",
      redirect: "error",
    };
    if (req.method !== "GET" && req.method !== "HEAD") {
      const body = scopedBody ?? await req.text();
      init.body = body || "{}";
    }
    const res = await fetch(url, init);
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = { ok: false, error: `Bank odpowiedział kodem ${res.status}.` };
    }
    return NextResponse.json(json, { status: res.status, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: `Brak połączenia z bankiem (${BANK_URL}): ${e instanceof Error ? e.message : "błąd sieci"}` },
      { status: 502 },
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return forward(req, path);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return forward(req, path);
}
