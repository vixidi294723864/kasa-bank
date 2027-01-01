import {createHash,timingSafeEqual} from "node:crypto";
import {useOnePin} from "@/lib/kasa-pin-server";
import {runPrivateAutomation} from "@/lib/kasa-cron-server";
// Harmonogram (Vercel cron): raz dziennie uruchamia automat promocji i kuponów dla wszystkich sklepów.
// Gdy kasa jest otwarta wcześniej, automat i tak uzupełnia zaległe dni przy otwarciu kasy.
import { NextResponse } from "next/server";
import { runAutomationForStore } from "@/lib/automation-run";
import { getBackend, isSupabaseConfigured } from "@/lib/backend";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req:Request) {
  if(useOnePin){
    const secret=process.env.CRON_SECRET;
    const hash=(value:string)=>createHash("sha256").update(value).digest();
    if(!secret||secret.length<32||!timingSafeEqual(hash(req.headers.get("authorization")??""),hash("Bearer "+secret)))
      return NextResponse.json({ok:false},{status:401});
    try {
      const result=await runPrivateAutomation();
      return NextResponse.json({ok:result.conflicts===0,...result},{status:result.conflicts>0?409:200});
    } catch {
      return NextResponse.json({ok:false,error:"Automat niedostępny."},{status:503});
    }
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, mode: "local", note: "Automat działa przy otwarciu kasy." });
  }
  const backend = await getBackend();
  const stores = await backend.listStores();
  const results: { store: string; promosCreated: number; couponsCreated: number }[] = [];
  for (const store of stores) {
    if (store.blocked) continue;
    try {
      const res = await runAutomationForStore(backend, store.id);
      results.push({ store: store.id, promosCreated: res.promosCreated.length, couponsCreated: res.couponsCreated.length });
    } catch (e) {
      results.push({ store: store.id, promosCreated: -1, couponsCreated: -1 });
      console.error("Automat:", store.id, e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ ok: true, results });
}
