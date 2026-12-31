// API banku dla kasy (KasaSklep). Wspólny klucz: zmienna środowiskowa BANK_API_KEY (nie w repo).
// Akcje: ping, pay (karta albo kod), payouts (wypłaty pracowników sklepu), taxes (podatki sklepu).
import { NextRequest, NextResponse } from "next/server";
import { loadBankState, loadKasaStaff, saveBankState } from "@/lib/db";
import {
  bankNow,
  ensureBankExtras,
  payByCard,
  payCode,
  payKasaPayouts,
  payKasaTax,
  runAutomation,
  syncKasaStaff,
  type BankState,
  type TaxKind,
} from "@/lib/bank";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function keyOk(req: NextRequest, bodyKey?: string): boolean {
  const expected = process.env.BANK_API_KEY || "";
  if (!expected) return false;
  const given = req.headers.get("x-bank-key") || bodyKey || req.nextUrl.searchParams.get("key") || "";
  return given.length > 0 && given === expected;
}

function noKey() {
  return NextResponse.json({ ok: false, error: "Brak klucza BANK_API_KEY po stronie banku albo klucz się nie zgadza." }, { status: 401 });
}

async function withState(fn: (s: BankState, now: Date) => string | Record<string, unknown> | Promise<string | Record<string, unknown>>) {
  let state = await loadBankState();
  if (!state) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 500 });
  state = structuredClone(state);
  ensureBankExtras(state);
  try {
    const kasa = await loadKasaStaff();
    syncKasaStaff(state, kasa.staff, kasa.stores, bankNow(state));
  } catch {
    // Brak dostępu do tabeli staff kasy nie blokuje płatności.
  }
  runAutomation(state);
  const now = bankNow(state);
  try {
    const result = await fn(state, now);
    await saveBankState(state);
    return NextResponse.json(typeof result === "string" ? { ok: true, message: result } : { ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Operacja nie udała się." }, { status: 400 });
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (action === "ping") {
    return NextResponse.json({ ok: keyOk(req), service: "banksawrk", time: new Date().toISOString() });
  }
  if (!keyOk(req)) return noKey();
  if (action === "payouts") {
    return withState((s) => ({ orders: s.payoutOrders ?? [] }));
  }
  if (action === "taxes") {
    return withState((s) => ({ bills: s.taxes, storeBalance: s.accounts.find((a) => a.ownerType === "store")?.balance ?? 0 }));
  }
  return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (!keyOk(req, typeof body.key === "string" ? body.key : undefined)) return noKey();

  if (action === "pay") {
    const method = body.method === "code" ? "code" : "card";
    const amount = Math.round(Number(body.amount));
    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Zakup w sklepie";
    return withState((s, now) => {
      if (method === "code") {
        const code = String(body.code ?? "").replace(/\D/g, "");
        const pc = s.codes.find((c) => c.code === code);
        if (pc && pc.status === "active" && pc.amount !== amount) {
          throw new Error(`Kod jest na kwotę ${(pc.amount / 100).toFixed(2)} zł, a do zapłaty jest ${(amount / 100).toFixed(2)} zł.`);
        }
        const msg = payCode(s, { code, pin: String(body.pin ?? ""), title }, now);
        return { message: msg.replace("kodem", "kodem z banku"), amount };
      }
      const res = payByCard(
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
    });
  }

  if (action === "payouts") {
    const period = typeof body.period === "string" ? body.period : "";
    const rawItems = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
    const items = rawItems.map((it) => ({
      staffId: String(it.staffId ?? ""),
      name: String(it.name ?? ""),
      amount: Math.round(Number(it.amount) || 0),
    }));
    if (items.length === 0) return NextResponse.json({ ok: false, error: "Brak pracowników do wypłaty." }, { status: 400 });
    return withState((s, now) => {
      const order = payKasaPayouts(s, { period, items }, now);
      const paid = order.items.filter((i) => i.status === "paid").length;
      return { order, message: `Zlecenie wypłat: ${paid} z ${order.items.length} wypłat wykonanych.` };
    });
  }

  if (action === "taxes") {
    const kindRaw = String(body.kind ?? "VAT") as TaxKind;
    const kind: TaxKind = kindRaw === "PIT" || kindRaw === "ZUS" ? kindRaw : "VAT";
    const period = String(body.period ?? "");
    const amount = Math.round(Number(body.amount));
    const note = typeof body.note === "string" ? body.note : undefined;
    return withState((s, now) => {
      const bill = payKasaTax(s, { kind, period, amount, note }, now);
      return { bill, message: `${bill.kind} za ${bill.period} zapłacony: ${(bill.amount / 100).toFixed(2)} zł z konta firmowego sklepu.` };
    });
  }

  return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
}
