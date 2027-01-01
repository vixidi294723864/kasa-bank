import { NextRequest, NextResponse } from "next/server";
import { BankWriteConflict, loadBankState, saveBankState, loginAllowed } from "@/lib/db";
import { buildInitialState } from "@/lib/initial";
import { runAutomation } from "@/lib/bank";
import { execute, Forbidden, login, once, session, sync, ticket, view } from "@/lib/server";

class PaymentLimit extends Error {}
const cookie = "bank-session";
function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET() {
  const row = await loadBankState();
  const s = row?.data ?? buildInitialState();
  return NextResponse.json({ emails: s.clients.map((c) => c.email).filter(Boolean) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (
    req.headers.get("origin") !== (process.env.BANK_ORIGIN || req.nextUrl.origin) ||
    req.headers.get("content-type") !== "application/json"
  )
    return reply({ error: "Nieprawidłowe źródło." }, 403);
  const body = await req.json().catch(() => null);
  if (!body || !["login", "refresh", "logout", "run"].includes(body.action))
    return reply({ error: "Nieprawidłowa operacja." }, 400);
  if (body.action === "logout") {
    const res = reply({ ok: true });
    res.cookies.delete(cookie);
    return res;
  }
  const signingIn = body.action === "login";
  const token = req.cookies.get(cookie)?.value;
  if (!signingIn && !token) return reply({ error: "Zaloguj się." }, 401);
  try {
    if (signingIn && !(await loginAllowed())) return reply({ error: "Za dużo prób. Spróbuj później." }, 429);
    const row = await loadBankState();
    const s = row?.data ?? buildInitialState();
    const before = JSON.stringify(row?.data);
    await sync(s);
    let actor;
    try {
      actor = signingIn
        ? login(s, body.role, String(body.email ?? ""), String(body.password ?? ""), String(body.pin ?? ""))
        : session(s, token!);
    } catch {
      return reply({ error: "Sesja wygasła lub dane logowania są błędne." }, 401);
    }
    runAutomation(s);
    let message = "";
    if (body.action === "run") {
      try {
        const op = await once(s, actor.type + ":" + actor.id, body.id, body.command, async () => {
          if (["payCode", "payByCard"].includes(body.command?.name) && !(await loginAllowed("payment")))
            throw new PaymentLimit();
          return execute(s, actor, body.command);
        });
        message = op.result;
      } catch (e) {
        if (e instanceof PaymentLimit) return reply({ error: "Limit prób płatności. Spróbuj za minutę." }, 429);
        if (e instanceof Forbidden) return reply({ error: "Brak dostępu do operacji." }, 403);
        return reply(
          { error: e instanceof Error && !(e instanceof TypeError) ? e.message : "Nieprawidłowe dane." },
          400,
        );
      }
    }
    const res = reply({ ...view(s, actor), message });
    if (signingIn)
      res.cookies.set(cookie, ticket(s, actor), {
        httpOnly: true,
        secure: !req.headers.get("origin")?.startsWith("http://127.0.0.1:"),
        sameSite: "strict",
        maxAge: 1800,
        path: "/",
      });
    if (before !== JSON.stringify(s)) await saveBankState(s, row?.updated_at ?? null);
    return res;
  } catch (e) {
    if (e instanceof BankWriteConflict) return reply({ error: e.message }, 409);
    return reply({ error: "Bank chwilowo niedostępny. Sprawdź historię przed ponowieniem." }, 503);
  }
}
