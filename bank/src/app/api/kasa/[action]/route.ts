import { verifyPin } from "@/lib/credentials";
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
  verifyBankCard,
  linkLoyaltyCard,
  unlinkLoyaltyCard,
  payByLoyalty,
  refundByLoyalty,
  refundCardPay,
  cardpayInfo,
  loyaltyLinkStatus,
  runAutomation,
  settleKasaCash,
  warsawDay,
  warsawEndOfDay,
  type BankState,
  type CheckoutOrder,
  type TaxKind,
} from "@/lib/bank";
import { loadKasaCash } from "@/lib/db";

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
      if (["pay", "loyalty-link"].includes(operation.action) && !(await loginAllowed("payment"))) throw new PaymentLimit();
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

function pay(s: BankState, body: Record<string, unknown>, amount: number, now: Date, receiptId?: string) {
  const method = body.method === "code" ? "code" : "card";
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Zakup w sklepie";
  const channel = body.channel === "online" ? "online" : "pos";
  const rid = typeof body.receiptId === "string" ? body.receiptId : receiptId;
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
      channel,
      receiptId: rid,
    },
    now,
  );
  return { message: res.message, clientName: res.clientName, amount: res.amount };
}

async function checkout(id: string, body: Record<string, unknown>) {
  const { storeId, amount, command } = body;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
      || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0
      || (command !== "charge" && command !== "status" && command !== "cancel")
      || (command === "charge" && body.method !== "card" && body.method !== "code" && body.method !== "cardpay")
      || (command === "charge" && body.method === "cardpay" && (typeof body.loyaltyCardNumber !== "string" || !/^\d{1,40}$/.test(body.loyaltyCardNumber)))) {
    return NextResponse.json({ ok: false, error: "Nieprawidłowe zlecenie płatności." }, { status: 400 });
  }
  try {
    if (typeof storeId !== "string" || storeId !== process.env.BANK_STORE_ID) throw new Forbidden();
    const snapshot = await loadBankState();
    if (!snapshot) throw new Error();
    const state = snapshot.data;
    const shops = state.accounts.filter((a) => a.ownerType === "store");
    if (shops.length !== 1 || shops[0].ownerId !== storeId) throw new Forbidden();

    const prior = state.checkoutOrders?.[id];
    const respond = (result: { status: CheckoutOrder["status"] | "pending"; amount: number }) =>
      NextResponse.json({ ok: true, status: result.status, amount: result.amount }, { headers: { "Cache-Control": "no-store" } });
    if (prior) {
      if (prior.storeId !== storeId || prior.amount !== amount) throw new Forbidden();
      return respond(prior);
    }
    if (command === "status") return respond({ status: "pending", amount });

    let status: CheckoutOrder["status"] = "cancelled";
    let originalAccountId: string | undefined;
    if (command === "charge") {
      if (!(await loginAllowed("payment"))) throw new PaymentLimit();
      ensureBankExtras(state);
      await sync(state);
      runAutomation(state);
      const draft = structuredClone(state);
      try {
        if (body.method === "cardpay") {
          const loyaltyCardNumber = String(body.loyaltyCardNumber);
          const link = draft.loyaltyLinks.find((l) => l.loyaltyCardNumber === loyaltyCardNumber);
          payByLoyalty(draft, {
            loyaltyCardNumber,
            amount,
            title: "Zakup CardPay " + id,
            receiptId: typeof body.receiptId === "string" ? body.receiptId : id,
          }, bankNow(draft));
          originalAccountId = link?.bankAccountId;
          if (!originalAccountId) throw new Error("Brak oryginalnego rachunku.");
        } else {
          pay(draft, {
            method: body.method,
            cardNumber: body.cardNumber,
            barcode: body.barcode,
            code: body.code,
            pin: body.pin,
            title: "Zakup w sklepie " + id,
            channel: body.channel,
            receiptId: body.receiptId ?? id,
          }, amount, bankNow(draft), id);
        }
        Object.assign(state, draft);
        status = "paid";
      } catch {
        status = "declined";
      }
    }
    // The journal contains the merchant, reserved amount, terminal outcome and CardPay source account.
    const result: CheckoutOrder = {
      storeId, amount, status,
      method: body.method === "code" ? "code" : body.method === "cardpay" ? "cardpay" : "card",
      receiptId: typeof body.receiptId === "string" ? body.receiptId : id,
      ...(originalAccountId ? { originalAccountId } : {}),
      ...(body.method === "cardpay" ? { loyaltyCardNumber: String(body.loyaltyCardNumber) } : {}),
    };
    (state.checkoutOrders ??= {})[id] = result;
    // The first committed outcome wins, including cancellation racing a charge.
    await saveBankState(state, snapshot.updated_at);
    return respond(result);
  } catch (error) {
    const status = error instanceof Forbidden ? 403
      : error instanceof PaymentLimit ? 429
      : error instanceof BankWriteConflict ? 409 : 503;
    return NextResponse.json({ ok: false, error: "Sprawdź stan zlecenia przed kolejną próbą." }, { status });
  }
}

async function cashSettlement(manual = false) {
  try {
    const storeId = process.env.BANK_STORE_ID;
    if (!storeId) throw new Forbidden();
    const snapshot = await loadBankState();
    if (!snapshot) throw new Error();
    const state = snapshot.data;
    ensureBankExtras(state);
    const shops = state.accounts.filter((a) => a.ownerType === "store");
    if (shops.length !== 1 || shops[0].ownerId !== storeId) throw new Forbidden();
    await sync(state);
    runAutomation(state);
    const now = bankNow(state);
    const cash = await loadKasaCash();
    const existing = (state.cashSettlements ?? []).filter((s) => s.storeId === storeId);
    const settledReceipts = new Set(existing.flatMap((s) => s.receiptIds ?? []));
    const settledRefunds = new Set(existing.flatMap((s) => s.refundIds ?? []));
    // Legacy day-level settlements (without source ids) close that whole day and are never recalculated.
    const legacyDays = new Set(existing.filter((s) => !s.receiptIds && !s.refundIds).map((s) => s.day));
    const groups = new Map<string, { cashIn: number; refunds: number; receiptIds: string[]; refundIds: string[] }>();
    const group = (day: string) => {
      let g = groups.get(day);
      if (!g) { g = { cashIn: 0, refunds: 0, receiptIds: [], refundIds: [] }; groups.set(day, g); }
      return g;
    };
    const cutoff = (day: string) => warsawEndOfDay(day).getTime() <= now.getTime();
    for (const r of cash.receipts) {
      if (r.payment !== "cash" || r.storeId !== storeId || settledReceipts.has(r.id)) continue;
      if (Date.parse(r.createdAt) > now.getTime()) continue;
      const day = warsawDay(new Date(r.createdAt));
      if (legacyDays.has(day)) continue;
      const g = group(day);
      g.cashIn += r.total;
      g.receiptIds.push(r.id);
    }
    for (const r of cash.refunds) {
      if (r.method !== "cash" || r.storeId !== storeId || settledRefunds.has(r.id)) continue;
      if (Date.parse(r.createdAt) > now.getTime()) continue;
      const day = warsawDay(new Date(r.createdAt));
      if (legacyDays.has(day)) continue;
      const g = group(day);
      g.refunds += r.amount;
      g.refundIds.push(r.id);
    }
    const days = [...groups.keys()].filter((d) => manual || cutoff(d)).sort();
    let created = 0;
    const createdIds: string[] = [];
    for (const day of days) {
      const g = groups.get(day)!;
      const before = state.cashSettlements?.length ?? 0;
      const rec = settleKasaCash(state, {
        storeId, day, cashIn: g.cashIn, refunds: g.refunds,
        receiptIds: g.receiptIds, refundIds: g.refundIds, manual,
      }, now);
      if ((state.cashSettlements?.length ?? 0) > before) { created += 1; createdIds.push(rec.id); }
    }
    if (created > 0) await saveBankState(state, snapshot.updated_at);
    const settlements = (state.cashSettlements ?? []).filter((s) => s.storeId === storeId).slice(0, 60);
    const settledDays = new Set(days);
    let remaining = 0;
    for (const [day, g] of groups) if (!settledDays.has(day)) remaining += g.cashIn - g.refunds;
    return NextResponse.json(
      { ok: true, created, settled: settlements.filter((s) => createdIds.includes(s.id)), settlements, cashOnHand: Math.max(0, remaining) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json({ ok: false, error: "Nie udało się rozliczyć gotówki kasy." }, {
      status: error instanceof Forbidden ? 403 : error instanceof BankWriteConflict ? 409 : 503,
    });
  }
}

async function payoutBatch(id: string, body: Record<string, unknown>) {
  const period = body.period;
  const rows = body.items;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
      typeof period !== "string" || period.length > 95 || !Array.isArray(rows) || rows.length < 1 || rows.length > 100) {
    return NextResponse.json({ok:false,error:"Nieprawidłowa paczka wypłat."},{status:400});
  }
  const items: {staffId:string;name:string;amount:number}[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row.staffId !== "string" || !row.staffId || row.staffId.length > 120 ||
        typeof row.name !== "string" || !row.name || row.name.length > 80 ||
        !Number.isSafeInteger(row.amount) || row.amount <= 0 || row.amount > 100_000_000 || ids.has(row.staffId)) {
      return NextResponse.json({ok:false,error:"Nieprawidłowa pozycja wypłaty."},{status:400});
    }
    ids.add(row.staffId);
    items.push({staffId:row.staffId,name:row.name,amount:row.amount});
  }
  try {
    const storeId = process.env.BANK_STORE_ID;
    if (!storeId || body.storeId !== storeId) throw new Forbidden();
    const snapshot = await loadBankState();
    if (!snapshot) throw new Error();
    const state = snapshot.data;
    ensureBankExtras(state);
    const shops = state.accounts.filter(account => account.ownerType === "store");
    if (shops.length !== 1 || shops[0].ownerId !== storeId) throw new Forbidden();
    const previous = state.payoutOrders.find(order => order.kasaBatchId === id);
    if (previous && (previous.period !== period || previous.items.length !== items.length ||
      items.some((item,index) => item.staffId !== previous.items[index].staffId ||
        item.amount !== previous.items[index].amount || item.name !== previous.items[index].name))) throw new Forbidden();
    let order = previous;
    if (!order) {
      await sync(state);
      for (const it of items) {
        const link = state.kasaLinks.find(row => row.staffId === it.staffId);
        if (link && link.storeId !== storeId) throw new Forbidden();
      }
      runAutomation(state);
      order = payKasaPayouts(state,{period,items},bankNow(state));
      order.kasaBatchId = id;
      await saveBankState(state,snapshot.updated_at);
    }
    return NextResponse.json({
      ok:true,id,orderId:order.id,
      items:order.items.map(({staffId,amount,status})=>({staffId,amount,status})),
    },{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return NextResponse.json({ok:false,error:"Sprawdź stan paczki wypłat."},{
      status:error instanceof Forbidden ? 403 : error instanceof BankWriteConflict ? 409 : 503,
    });
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (action === "ping") {
    if (!keyOk(req)) return noKey();
    return NextResponse.json({ ok: true, service: "banksawrk", time: new Date().toISOString() });
  }
  if (!keyOk(req)) return noKey();
  if (action === "cardpay-info") {
    const snapshot = await loadBankState();
    if (!snapshot) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 503 });
    const state = snapshot.data;
    ensureBankExtras(state);
    return NextResponse.json({ ok: true, ...cardpayInfo(state, { receiptId: String(req.nextUrl.searchParams.get("receiptId") ?? "") }) }, { headers: { "Cache-Control": "no-store" } });
  }
  if (action === "cash-settlement") {
    const storeId = process.env.BANK_STORE_ID;
    if (!storeId) return NextResponse.json({ ok: false, error: "Brak sklepu." }, { status: 403 });
    const snapshot = await loadBankState();
    if (!snapshot) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 503 });
    const state = snapshot.data;
    ensureBankExtras(state);
    const now = bankNow(state);
    const list = (state.cashSettlements ?? []).filter((s) => s.storeId === storeId);
    const settledReceipts = new Set(list.flatMap((s) => s.receiptIds ?? []));
    const settledRefunds = new Set(list.flatMap((s) => s.refundIds ?? []));
    const legacyDays = new Set(list.filter((s) => !s.receiptIds && !s.refundIds).map((s) => s.day));
    let cashOnHand = 0;
    try {
      const cash = await loadKasaCash();
      for (const r of cash.receipts) {
        if (r.payment !== "cash" || r.storeId !== storeId || settledReceipts.has(r.id)) continue;
        const day = warsawDay(new Date(r.createdAt));
        if (!legacyDays.has(day) && Date.parse(r.createdAt) <= now.getTime()) cashOnHand += r.total;
      }
      for (const r of cash.refunds) {
        if (r.method !== "cash" || r.storeId !== storeId || settledRefunds.has(r.id)) continue;
        const day = warsawDay(new Date(r.createdAt));
        if (!legacyDays.has(day) && Date.parse(r.createdAt) <= now.getTime()) cashOnHand -= r.amount;
      }
    } catch {
      cashOnHand = 0;
    }
    return NextResponse.json({ ok: true, settlements: list.slice(0, 60), cashOnHand: Math.max(0, cashOnHand) }, { headers: { "Cache-Control": "no-store" } });
  }
  if (action === "payouts") {
    return withState((s) => ({ orders: s.payoutOrders ?? [] }));
  }
  if (action === "taxes") {
    return withState((s) => ({
      bills: s.taxes,
      storeBalance: s.accounts.find((a) => a.ownerType === "store")?.balance ?? 0,
    }));
  }
  if (action === "company-balance") {
    const snapshot = await loadBankState();
    if (!snapshot) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 503 });
    const state = snapshot.data;
    ensureBankExtras(state);
    const store = state.accounts.find((a) => a.ownerType === "store");
    if (!store) return NextResponse.json({ ok: false, error: "Nie znaleziono konta firmowego sklepu." }, { status: 404 });
    return NextResponse.json({ ok: true, balance: store.balance, currency: store.currency ?? "PLN", asOf: bankNow(state).toISOString() }, { headers: { "Cache-Control": "no-store" } });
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
  if (action === "checkout") return checkout(operation.id.toLowerCase(), body);
  if (action === "payout-batch") return payoutBatch(operation.id.toLowerCase(), body);
  if (action === "cash-settlement") return cashSettlement(body.manual === true);
  if (action === "pay") {
    const amount = Math.round(Number(body.amount));
    return withState((s, now) => pay(s, body, amount, now), operation);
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

  // Token integracji obsługuje tylko skonfigurowany sklep.
  const mappedStore = process.env.BANK_STORE_ID;
  if (["loyalty-link", "loyalty-status"].includes(action) && body.storeId !== undefined &&
      (!mappedStore || body.storeId !== mappedStore)) {
    return NextResponse.json({ ok: false, error: "Sklep nie jest powiązany z bankiem." }, { status: 403 });
  }

  if (action === "loyalty-status") {
    const snapshot = await loadBankState();
    if (!snapshot) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 503 });
    const state = snapshot.data;
    ensureBankExtras(state);
    if (body.storeId && state.loyaltyLinks.some(link => link.loyaltyCardNumber === body.loyaltyCardNumber && link.storeId !== mappedStore)) {
      return NextResponse.json({ ok: false, error: "Karta lojalnościowa należy do innego sklepu." }, { status: 403 });
    }
    const r = loyaltyLinkStatus(state, { loyaltyCardNumber: String(body.loyaltyCardNumber ?? "") });
    return NextResponse.json({ ok: true, ...r }, { headers: { "Cache-Control": "no-store" } });
  }

  if (action === "loyalty-verify") {
    if (!(await loginAllowed("payment"))) {
      return NextResponse.json({ ok: false, error: "Za dużo prób. Spróbuj za minutę." }, { status: 429 });
    }
    const snapshot = await loadBankState();
    if (!snapshot) return NextResponse.json({ ok: false, error: "Bank nie ma jeszcze danych." }, { status: 503 });
    const state = snapshot.data;
    ensureBankExtras(state);
    try {
      return NextResponse.json({ ok: true, ...verifyBankCard(state, { cardNumber: body.cardNumber as string, barcode: body.barcode as string, pin: body.pin as string }, bankNow(state), verifyPin) }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Błąd weryfikacji." }, { status: 400 });
    }
  }

  if (action === "loyalty-link") {
    const op = { id: req.headers.get("idempotency-key") ?? "", action, body };
    return withState((s, now) => {
      if (body.storeId && s.loyaltyLinks.some(link => link.loyaltyCardNumber === body.loyaltyCardNumber && link.storeId !== mappedStore)) {
        throw new Forbidden();
      }
      return { message: linkLoyaltyCard(s, { storeId: String(body.storeId ?? process.env.BANK_STORE_ID ?? ""), loyaltyCardNumber: String(body.loyaltyCardNumber ?? ""), cardNumber: body.cardNumber as string, barcode: body.barcode as string, pin: body.pin as string, managerId: body.managerId as string }, now, verifyPin) };
    }, op);
  }

  if (action === "loyalty-unlink") {
    const op = { id: req.headers.get("idempotency-key") ?? "", action, body };
    return withState((s, now) => ({ message: unlinkLoyaltyCard(s, { storeId: String(body.storeId ?? ""), loyaltyCardNumber: String(body.loyaltyCardNumber ?? ""), managerId: body.managerId as string }, now) }), op);
  }

  if (action === "cardpay-refund") {
    return withState((s, now) => {
      const receiptId = String(body.receiptId ?? "");
      const amount = Math.round(Number(body.amount));
      const storeId = process.env.BANK_STORE_ID;
      if (!storeId) throw new Forbidden();
      const order = Object.values(s.checkoutOrders ?? {}).find((o) => o.receiptId === receiptId && o.storeId === storeId);
      if (!order) throw new Forbidden();
      const r = refundCardPay(s, { receiptId, amount, title: typeof body.title === "string" ? body.title : undefined }, now);
      return { ...r };
    }, operation);
  }

  if (action === "loyalty-charge") {
    const op = { id: req.headers.get("idempotency-key") ?? "", action, body };
    return withState((s, now) => {
      const r = payByLoyalty(s, { loyaltyCardNumber: String(body.loyaltyCardNumber ?? ""), amount: Number(body.amount), title: body.title as string, receiptId: body.receiptId as string }, now);
      return { ...r };
    }, op);
  }

  if (action === "loyalty-refund") {
    const op = { id: req.headers.get("idempotency-key") ?? "", action, body };
    return withState((s, now) => {
      const r = refundByLoyalty(s, { loyaltyCardNumber: String(body.loyaltyCardNumber ?? ""), amount: Number(body.amount), title: body.title as string, receiptId: body.receiptId as string }, now);
      return { ...r };
    }, op);
  }

  return NextResponse.json({ ok: false, error: "Nieznana akcja." }, { status: 404 });
}
