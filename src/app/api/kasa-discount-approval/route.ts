import { NextRequest, NextResponse } from "next/server";
import { pinHash, requestAllowed, rpc, sessionHash, useOnePin } from "@/lib/kasa-pin-server";
import { workFromSnapshot, type WorkSnapshot } from "@/lib/kasa-work-server";
import { normalizeScope } from "@/lib/discount-approval";

const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const DIGEST = /^[a-f0-9]{64}$/;

type Approved = { status: string; approval?: string; expiresAt?: string };

export async function POST(req: NextRequest) {
  if (!useOnePin) return reply({ error: "Tryb PIN wyłączony." }, 404);
  if (!requestAllowed(req)) return reply({ error: "Niedozwolone źródło żądania." }, 403);
  const token = sessionHash(req);
  if (!token) return reply({ error: "Zaloguj się PIN-em." }, 401);
  const raw = await req.text();
  if (raw.length > 16000) return reply({ error: "Za duże żądanie." }, 413);
  try {
    const input = JSON.parse(raw) as Record<string, unknown>;
    const work = await rpc<WorkSnapshot | null>("kasa_pin_work_read", { p_token: token });
    if (!work || !["owner", "manager", "seller"].includes(work.role))
      return reply({ error: "Brak dostępu do kasy." }, 403);
    if (!(await workFromSnapshot(token, work).status()).maySell)
      return reply({ error: "Sprawdź zmianę i status pracy." }, 403);
    const scope = normalizeScope(input.scope);
    const digest = input.cartDigest;
    if (!scope || typeof digest !== "string" || !DIGEST.test(digest))
      return reply({ error: "Nieprawidłowy zakres zgody lub koszyk." }, 400);

    if (input.action === "approve") {
      const card = typeof input.card === "string" ? input.card.replace(/\D/g, "") : "";
      const pin = typeof input.pin === "string" ? input.pin : "";
      if (!/^\d{6,20}$/.test(card) || !/^\d{4}$/.test(pin))
        return reply({ error: "Podaj kod karty oraz czterocyfrowy PIN menedżera." }, 400);
      // Serwer ustala menedżera wyłącznie w sklepie kasjera z sesji; kod karty sam nie wystarcza.
      const manager = await rpc<string | null>("kasa_pin_discount_manager", { p_token: token, p_card: card });
      if (!manager) return reply({ error: "Karta menedżera nie należy do tego sklepu." }, 403);
      const pinDigest = pinHash(manager, input.pin);
      if (!pinDigest) return reply({ error: "Podaj czterocyfrowy PIN menedżera." }, 400);
      const result = await rpc<Approved>("kasa_pin_discount_approve", {
        p_token: token, p_manager: manager, p_pin: pinDigest, p_scope: scope, p_cart_digest: digest,
      });
      if (result?.status === "limited") return reply({ error: "Za dużo prób PIN-u. Spróbuj później." }, 429);
      if (result?.status !== "ok" || typeof result.approval !== "string")
        return reply({ error: "Nieprawidłowy PIN menedżera." }, 403);
      return reply({ ok: true, approval: result.approval, scope, cartDigest: digest });
    }

    if (input.action === "consume") {
      const approval = typeof input.approval === "string" ? input.approval : "";
      if (!/^[a-f0-9-]{36}$/i.test(approval)) return reply({ error: "Brak zgody menedżera." }, 400);
      const result = await rpc<string>("kasa_pin_discount_consume", {
        p_token: token, p_approval: approval, p_scope: scope, p_cart_digest: digest,
      });
      if (result === "expired") return reply({ error: "Zgoda menedżera wygasła. Potwierdź rabat ponownie." }, 409);
      if (result === "mismatch") return reply({ error: "Koszyk lub rabat się zmienił. Potwierdź rabat ponownie." }, 409);
      if (result !== "ok") return reply({ error: "Zgoda menedżera jest nieprawidłowa lub już użyta." }, 403);
      return reply({ ok: true });
    }

    return reply({ error: "Nieznana operacja." }, 400);
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Nie udało się potwierdzić rabatu." }, 400);
  }
}
