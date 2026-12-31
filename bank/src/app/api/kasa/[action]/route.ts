import { once, sync, Forbidden, matches, secureCardPayment, secureCodePayment } from "@/lib/server";
// API banku dla kasy (KasaSklep). Wspólny klucz: zmienna środowiskowa BANK_API_KEY (nie w repo).
// Akcje: ping, pay (karta albo kod), payouts (wypłaty pracowników sklepu), taxes (podatki sklepu).
import { NextRequest, NextResponse } from "next/server";
import { BankWriteConflict, loadBankState, saveBankState, loginAllowed } from "@/lib/db";
import {
  bankNow,
  ensureBankExtras,
  payKasaPayouts,
  payKasaTax,
  runAutomation,
  type BankState,
  type TaxKind,
} from "@/lib/bank";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function keyOk(req: NextRequest): boolean {
  const expected = process.env.BANK_API_KEY || "";
  if (!expected) return false;
  const given = req.headers.get("x-bank-key") || "";
  return expected.length >= 32 && matches(given, expected);
}

function noKey() {
  return NextResponse.json(
    { ok: false, error: "Brak klucza BANK_API_KEY po stronie banku albo klucz się nie zgadza." },
    { status: 401 },
  );
}

class PaymentLimit extends Error {}

async function withState(
  fn: (s: BankState, now: Date) => Record<string, unknown>,
  operation?: { id: string; action: string; body: unknown },
) {
  try {
    const snapshot = await loadBankState();
    if (!snapshot) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 503 });
    const state = snapshot.data;
    ensureBankExtras(state);
    const shops = state.accounts.filter((a) => a.ownerType === "store");
    if (shops.length !== 1 || shops[0].ownerId !== process.env.BANK_STORE_ID) throw new Forbidden();
    if (!operation)
      return NextResponse.json(
        { ok: true, ...fn(state, bankNow(state)) },
        { headers: { "Cache-Control": "no-store" } },
      );
    await sync(state);
    runAutomation(state);
    const { result, replay } = await once(state, "kasa:" + operation.action, operation.id, operation.body, async () => {
      if (operation.action === "pay" && !(await loginAllowed("payment"))) throw new PaymentLimit();
      return fn(state, bankNow(state));
    }).catch((e) => {
      if (e instanceof Forbidden || e instanceof PaymentLimit) throw e;
      return { result: null, replay: false };
    });
    if (!result)
      return NextResponse.json({ ok: false, error: "Bank odrzucił operację. Sprawdź dane i saldo." }, { status: 400 });
    if (!replay) await saveBankState(state, snapshot.updated_at);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof PaymentLimit)
      return NextResponse.json({ ok: false, error: "Limit prób płatności. Spróbuj za minutę." }, { status: 429 });
    if (e instanceof Forbidden)
      return NextResponse.json({ ok: false, error: "Brak dostępu lub niezgodne żądanie." }, { status: 403 });
    if (e instanceof BankWriteConflict) return NextResponse.json({ ok: false, error: e.message }, { status: 409 });
    return NextResponse.json(
      { ok: false, error: "Błąd zapisu lub odczytu banku. Sprawdź historię przed ponowieniem operacji." },
      { status: 503 },
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (action === "ping") {
    if (!keyOk(req)) return noKey();
    return NextResponse.json({ ok: true, service: "banksawrk", time: new Date().toISOString() });
  }
  if (!keyOk(req)) return noKey();
  if (action === "payouts") {
    return withState((s) => ({ orders: s.payoutOrders ?? [] }));
  }
  if (action === "taxes") {
    return withState((s) => ({
      bills: s.taxes,
      storeBalance: s.accounts.find((a) => a.ownerType === "store")?.balance ?? 0,
    }));
  }
  return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!keyOk(req)) return noKey();
  let body: Record<string, unknown> = {};
  try {
    const input = await req.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error();
    body = input;
  } catch {
    return NextResponse.json({ ok: false, error: "Nieprawidłowe dane żądania." }, { status: 400 });
  }

  const operation = { id: req.headers.get("idempotency-key") ?? "", action, body };
  if (!/^[a-f0-9-]{36}$/i.test(operation.id))
    return NextResponse.json({ ok: false, error: "Brak identyfikatora operacji." }, { status: 400 });
  if (action === "pay") {
    const method = body.method === "code" ? "code" : "card";
    const amount = Math.round(Number(body.amount));
    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Zakup w sklepie";
    return withState((s, now) => {
      if (method === "code") {
        const code = String(body.code ?? "").replace(/\D/g, "");
        const pc = s.codes.find((c) => c.code === code);
        if (pc && pc.status === "active" && pc.amount !== amount) {
          throw new Error(
            `Kod jest na kwotę ${(pc.amount / 100).toFixed(2)} zł, a do zapłaty jest ${(amount / 100).toFixed(2)} zł.`,
          );
        }
        const msg = secureCodePayment(s, { code, pin: String(body.pin ?? ""), title }, now);
        return { message: msg.replace("kodem", "kodem z banku"), amount };
      }
      const res = secureCardPayment(
        s,
        {
          cardNumber: typeof body.cardNumber === "string" ? body.cardNumber : undefined,
          barcode: typeof body.barcode === "string" ? body.barcode : undefined,
          pin: typeof body.pin === "string" ? body.pin : undefined,
          amount,
          title,
        },
        now,
      );
      return { message: res.message, clientName: res.clientName, amount: res.amount };
    }, operation);
  }

  if (action === "payouts") {
    const period = typeof body.period === "string" ? body.period : "";
    const rawItems = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
    if (rawItems.some((it) => !it || typeof it !== "object" || Array.isArray(it))) {
      return NextResponse.json({ ok: false, error: "Nieprawidłowa lista wypłat." }, { status: 400 });
    }
    const items = rawItems.map((it) => ({
      staffId: String(it.staffId ?? ""),
      name: String(it.name ?? ""),
      amount: Math.round(Number(it.amount) || 0),
    }));
    if (items.length === 0)
      return NextResponse.json({ ok: false, error: "Brak pracowników do wypłaty." }, { status: 400 });
    return withState((s, now) => {
      const order = payKasaPayouts(s, { period, items }, now);
      const paid = order.items.filter((i) => i.status === "paid").length;
      return { order, message: `Zlecenie wypłat: ${paid} z ${order.items.length} wypłat wykonanych.` };
    }, operation);
  }

  if (action === "taxes") {
    const kindRaw = String(body.kind ?? "VAT") as TaxKind;
    const kind: TaxKind = kindRaw === "PIT" || kindRaw === "ZUS" ? kindRaw : "VAT";
    const period = String(body.period ?? "");
    const amount = Math.round(Number(body.amount));
    const note = typeof body.note === "string" ? body.note : undefined;
    return withState((s, now) => {
      const bill = payKasaTax(s, { kind, period, amount, note }, now);
      return {
        bill,
        message: `${bill.kind} za ${bill.period} zapłacony: ${(bill.amount / 100).toFixed(2)} zł z konta firmowego sklepu.`,
      };
    }, operation);
  }

  return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
}
