import { NextRequest, NextResponse } from "next/server";
import { requestAllowed, sessionHash, useOnePin } from "@/lib/kasa-pin-server";
import { loadWork, workOperations, WorkConflict } from "@/lib/kasa-work-server";

const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(req: NextRequest) {
  if (!useOnePin) return reply({ error: "Tryb PIN wyłączony." }, 404);
  if (!requestAllowed(req)) return reply({ error: "Niedozwolone źródło żądania." }, 403);
  const token = sessionHash(req);
  if (!token) return reply({ error: "Zaloguj się PIN-em." }, 401);
  const input = await req.json().catch(() => null);
  const action = input?.action;
  if (typeof action !== "string" || (action !== "status" && !Object.hasOwn(workOperations, action)))
    return reply({ error: "Nieznane polecenie." }, 400);
  try {
    const work = await loadWork(token,action==="close");
    if (!work) return reply({ error: "Brak dostępu do zmiany lub publiczne uprawnienia są jeszcze otwarte." }, 403);
    if (action === "status") return reply(await work.status());
    await work.run(action as keyof typeof workOperations);
    return reply({ ok: true });
  } catch (error) {
    if (error instanceof WorkConflict)
      return reply({ error: "Zmiana została zaktualizowana. Odśwież stan i ponów." }, 409);
    return reply({ error: error instanceof Error ? error.message : "Operacja nie powiodła się." }, 400);
  }
}
