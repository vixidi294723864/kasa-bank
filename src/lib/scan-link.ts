// Łącze między kasą (iPad) a skanerem (telefon).
// Dwa kanały działają równolegle:
//  1) BroadcastChannel – ta sama przeglądarka (np. dwie karty, tryb lokalny),
//  2) Supabase Realtime (broadcast) – różne urządzenia, gdy Supabase jest skonfigurowane.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabasePublicKey } from "./backend";

export type ScanMessage =
  | { type: "hello"; from: "phone" }
  | { type: "state"; from: "pos"; storeName: string; staffName: string; qty: number }
  | { type: "scan"; from: "phone"; code: string; qty: number }
  | { type: "ack"; from: "pos"; ok: boolean; kind: "product" | "customer" | "manager" | "unknown"; text: string; qty?: number }
  | { type: "bye"; from: "phone" | "pos" };

export interface ScanLink {
  send(msg: ScanMessage): void;
  onMessage(cb: (msg: ScanMessage) => void): void;
  close(): Promise<void>;
}

export function scanChannelName(code: string): string {
  return `kasasklep-scan-${code}`;
}

export async function openScanLink(code: string): Promise<ScanLink> {
  const listeners = new Set<(m: ScanMessage) => void>();
  const emit = (m: ScanMessage) => listeners.forEach((cb) => cb(m));

  // 1) BroadcastChannel
  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(scanChannelName(code));
      bc.onmessage = (ev) => {
        if (ev.data && typeof ev.data === "object" && "type" in ev.data) emit(ev.data as ScanMessage);
      };
    }
  } catch {
    bc = null;
  }

  // 2) Supabase Realtime (broadcast)
  let channel: RealtimeChannel | null = null;
  let supa: Awaited<ReturnType<typeof import("@supabase/supabase-js").createClient>> | null = null;
  const supaReady = (async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const mod = await import("@supabase/supabase-js");
      supa = mod.createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.KASA_SUPABASE_SERVICE_KEY || supabasePublicKey()!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      channel = supa.channel(scanChannelName(code), { config: { broadcast: { self: false } } });
      channel.on("broadcast", { event: "msg" }, (payload) => {
        const msg = payload?.payload as ScanMessage | undefined;
        if (msg && typeof msg === "object" && "type" in msg) emit(msg);
      });
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        channel!.subscribe((status) => {
          if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") done();
        });
        setTimeout(done, 2500);
      });
    } catch {
      // brak Realtime – zostaje BroadcastChannel
    }
  })();

  await supaReady;

  return {
    send(msg: ScanMessage) {
      try {
        bc?.postMessage(msg);
      } catch {
        // ignorujemy
      }
      try {
        if (channel) void channel.send({ type: "broadcast", event: "msg", payload: msg });
      } catch {
        // ignorujemy
      }
    },
    onMessage(cb) {
      listeners.add(cb);
    },
    async close() {
      listeners.clear();
      try {
        bc?.close();
      } catch {
        // ignorujemy
      }
      try {
        if (supa && channel) await supa.removeChannel(channel);
      } catch {
        // ignorujemy
      }
    },
  };
}
