import { createHash } from "node:crypto";
// Przekaźnik kasy do API banku (BankSawrk). Klucz BANK_API_KEY zostaje na serwerze (nie w przeglądarce).
// Zmienne środowiskowe: BANK_APP_URL, BANK_API_KEY.
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BANK_URL = (process.env.BANK_APP_URL || "").replace(/\/+$/, "");

async function forward(req: NextRequest, path: string[]) {
  const key = process.env.BANK_API_KEY || "";
  if (key.length < 32 || !BANK_URL || (process.env.VERCEL_ENV === "preview" && BANK_URL.includes("banksawrk.vercel.app"))) {
    return NextResponse.json(
      { ok: false, error: "Brak klucza BANK_API_KEY w kasie (ustaw zmienną środowiskową)." },
      { status: 500 },
    );
  }
  const action = path.join("/");
  const allowed = req.method === "GET" ? ["ping", "payouts", "taxes"] : ["pay", "payouts", "taxes"];
  if (path.length !== 1 || !allowed.includes(action)) {
    return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
  }
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ ok: false, error: "Niedozwolone źródło żądania." }, { status: 403 });
  }
  // Publiczny profil pracownika kasy nie jest poświadczeniem bankowym.
  const token = req.headers.get("x-operator") ?? "";
  const digest = createHash("sha256").update(token).digest("hex");
  const operators = JSON.parse(process.env.BANK_OPERATORS_JSON || "{}");
  const role = token.length >= 32 ? operators[digest] : undefined;
  if (!["owner", "manager", "seller"].includes(role) || (role === "seller" && action !== "pay" && action !== "ping")) {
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
      const body = await req.text();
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
