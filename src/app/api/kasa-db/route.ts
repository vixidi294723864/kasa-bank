import { NextRequest, NextResponse } from "next/server";
import { rpc, sessionHash } from "@/lib/kasa-pin-server";

const ALLOWED_METHODS = new Set(["GET", "POST", "PATCH", "PUT", "DELETE", "HEAD"]);
const FORWARDED_HEADERS = new Set(["accept", "content-type", "prefer", "range", "accept-profile", "content-profile"]);

function isSafePath(path: string): boolean {
  // path ma postac /rest/v1/<tabela>... albo /rest/v1/rpc/<funkcja>...
  const match = path.match(/^\/rest\/v1\/(.+)$/);
  if (!match) return false;
  const rest = match[1].split("?")[0];
  const parts = rest.split("/").filter(Boolean);
  if (parts.length === 0) return false;
  if (parts[0] === "rpc") {
    if (parts.length !== 2) return false;
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(parts[1]);
  }
  if (parts.length > 2) return false;
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(parts[0]);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const requestOrigin = new URL(req.url).origin;
  if (origin && origin !== requestOrigin) {
    return NextResponse.json({ error: "Niedozwolone źródło." }, { status: 403 });
  }

  const url = process.env.KASA_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.KASA_SUPABASE_SERVICE_KEY;
  const fallbackKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const key = serviceKey || fallbackKey;
  if (!url || !key) {
    return NextResponse.json({ error: "Brak konfiguracji bazy." }, { status: 503 });
  }

  let body: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane." }, { status: 400 });
  }

  const method = String(body.method || "GET").toUpperCase();
  const path = String(body.path || "");
  if (!ALLOWED_METHODS.has(method)) {
    return NextResponse.json({ error: "Niedozwolona metoda." }, { status: 400 });
  }
  if (!path.startsWith("/rest/v1/") || !isSafePath(path)) {
    return NextResponse.json({ error: "Niedozwolona ścieżka." }, { status: 400 });
  }

  // Publiczne tylko to, co potrzebne do ekranu logowania (bez PIN-ów i kodów kart).
  const safeStaffSelect = "id,store_id,name,role,created_at";
  function isSafeStaffQuery(p: string): boolean {
    try {
      const u = new URL(p, "http://x");
      const sel = u.searchParams.get("select");
      if (sel !== safeStaffSelect) return false;
      const store = u.searchParams.get("store_id");
      if (!store || !/^eq\.[A-Za-z0-9_:-]{1,100}$/.test(store)) return false;
      return true;
    } catch {
      return false;
    }
  }
  const publicStores = method === "GET" && /^\/rest\/v1\/stores(\?.*)?$/.test(path);
  const publicStaff = method === "GET" && /^\/rest\/v1\/staff(\?.*)?$/.test(path) && isSafeStaffQuery(path);
  const publicRpc = method === "POST" && /^\/rest\/v1\/rpc\/(kasa_pin_login|kasa_pin_bootstrap)(\?.*)?$/.test(path);
  const isPublic = publicStores || publicStaff || publicRpc;

  // Kazdy inny odczyt, zapis i RPC wymaga aktywnej sesji PIN.
  if (!isPublic) {
    const token = sessionHash(req);
    if (!token) return NextResponse.json({ error: "Brak sesji." }, { status: 403 });
    try {
      const rows = await rpc<any[]>("kasa_pin_session", { p_token: token });
      if (!Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({ error: "Brak sesji." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Brak sesji." }, { status: 403 });
    }
  }


  const forwardedHeaders: Record<string, string> = {};
  const incomingHeaders = body.headers || {};
  for (const [k, v] of Object.entries(incomingHeaders)) {
    if (FORWARDED_HEADERS.has(k.toLowerCase())) forwardedHeaders[k] = String(v);
  }
  forwardedHeaders.apikey = key;
  forwardedHeaders.Authorization = `Bearer ${key}`;

  const targetUrl = `${url.replace(/\/$/, "")}${path}`;
  const init: RequestInit = {
    method,
    headers: forwardedHeaders,
  };
  if (method !== "GET" && method !== "HEAD" && body.body !== undefined) {
    init.body = body.body;
  }

  const upstream = await fetch(targetUrl, init);
  const responseHeaders = new Headers();
  const copyHeaders = ["content-type", "content-range", "preference-applied", "location"];
  for (const h of copyHeaders) {
    const v = upstream.headers.get(h);
    if (v) responseHeaders.set(h, v);
  }
  const bodyless = method === "HEAD" || [204, 205, 304].includes(upstream.status);
  const data = bodyless ? null : await upstream.arrayBuffer();
  return new NextResponse(data, { status: upstream.status, headers: responseHeaders });
}
