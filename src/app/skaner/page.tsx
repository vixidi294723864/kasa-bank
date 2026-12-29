"use client";

// Skaner na telefonie (/skaner): logowanie sklepu, PIN, kod 6-cyfrowy z kasy i skanowanie kodów kamerą.
import Link from "next/link";
import { ArrowLeft, Camera, CameraOff, CheckCircle2, Delete, Link2, LogOut, ScanBarcode, Send, Smartphone, Unlink, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "@/components/Logo";
import { PinLogin } from "@/components/PinLogin";
import { Alert, Badge, Btn, Field, Input, Spinner, cx } from "@/components/ui";
import { getBackend, type Backend } from "@/lib/backend";
import { normalizeScanned } from "@/lib/barcode";
import { openScanLink, type ScanLink } from "@/lib/scan-link";
import { DEMO_STORE } from "@/lib/seed";
import { ROLE_LABEL, type Staff, type Store } from "@/lib/types";
import { useZxingScanner } from "@/lib/use-zxing";

type Phase = "loading" | "store" | "pin" | "code" | "scan";

interface PosState {
  storeName: string;
  staffName: string;
  qty: number;
}

interface LogEntry {
  ok: boolean;
  text: string;
  at: number;
}

const QTY_CHOICES = [1, 2, 3, 6, 12];

export default function ScannerPage() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [store, setStore] = useState<Store | null>(null);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [staff, setStaff] = useState<Staff | null>(null);

  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [code, setCode] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [posState, setPosState] = useState<PosState | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [myQty, setMyQty] = useState(1);
  const [manual, setManual] = useState("");

  const linkRef = useRef<ScanLink | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const codeRef = useRef(code);
  codeRef.current = code;
  const myQtyRef = useRef(myQty);
  myQtyRef.current = myQty;

  const { running, error: camError, start, stop } = useZxingScanner(videoRef, (text) => sendScan(text));

  useEffect(() => {
    (async () => {
      const b = await getBackend();
      setBackend(b);
      setPhase("store");
    })();
  }, []);

  // Zamknięcie strony = rozłączenie skanera.
  useEffect(() => {
    return () => {
      try {
        linkRef.current?.send({ type: "bye", from: "phone" });
        void linkRef.current?.close();
      } catch {
        // ignorujemy
      }
    };
  }, []);

  /* ---------- logowanie sklepu i PIN ---------- */

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setBusy(true);
    setError("");
    try {
      const res = await backend.storeLogin(login, password);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const list = await backend.listStaff(res.store.id);
      list.sort((a, c) => ({ owner: 0, manager: 1, seller: 2, viewer: 3 })[a.role] - { owner: 0, manager: 1, seller: 2, viewer: 3 }[c.role]);
      setStore(res.store);
      setStaffList(list.filter((s) => s.role !== "viewer"));
      setPassword("");
      setPhase("pin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zalogować.");
    } finally {
      setBusy(false);
    }
  }

  /* ---------- łączenie z kasą ---------- */

  const disconnect = useCallback(async (message?: string) => {
    try {
      linkRef.current?.send({ type: "bye", from: "phone" });
      await linkRef.current?.close();
    } catch {
      // ignorujemy
    }
    linkRef.current = null;
    stop();
    setPosState(null);
    setConnecting(false);
    setConnectError(message ?? "");
    setPhase("code");
  }, [stop]);

  const connect = useCallback(
    async (rawCode: string) => {
      const c = rawCode.replace(/\D/g, "");
      if (c.length !== 6) {
        setConnectError("Kod musi mieć dokładnie 6 cyfr.");
        return;
      }
      setConnecting(true);
      setConnectError("");
      setPosState(null);
      setLog([]);
      setMyQty(1);
      try {
        linkRef.current?.send({ type: "bye", from: "phone" });
        await linkRef.current?.close();
      } catch {
        // ignorujemy
      }
      const link = await openScanLink(c);
      linkRef.current = link;

      let gotState = false;
      let finished = false;
      link.onMessage((msg) => {
        if (finished) return;
        if (msg.type === "state") {
          gotState = true;
          setPosState({ storeName: msg.storeName, staffName: msg.staffName, qty: msg.qty });
          setConnecting(false);
          setPhase("scan");
        } else if (msg.type === "ack") {
          setLog((l) => [{ ok: msg.ok, text: msg.text, at: Date.now() }, ...l].slice(0, 12));
          setMyQty(1);
        } else if (msg.type === "bye") {
          finished = true;
          void disconnect("Kasa została rozłączona.");
        }
      });

      // Wołamy kasę kilka razy, aż odpowie.
      for (let i = 0; i < 4 && !gotState && !finished; i++) {
        link.send({ type: "hello", from: "phone" });
        await new Promise((r) => setTimeout(r, 1000));
        if (linkRef.current !== link) return;
      }
      if (!gotState && !finished) {
        finished = true;
        await disconnect("Nie znaleziono kasy o tym kodzie. Sprawdź, czy okno „Skaner” jest otwarte na iPadzie, i spróbuj ponownie.");
      }
    },
    [disconnect],
  );

  const sendScan = useCallback((raw: string) => {
    const text = normalizeScanned(raw);
    if (!text) return;
    if (!linkRef.current || !posStateRef.current) return;
    linkRef.current.send({ type: "scan", from: "phone", code: text, qty: Math.max(1, Math.floor(myQtyRef.current)) });
  }, []);
  const posStateRef = useRef<PosState | null>(null);
  posStateRef.current = posState;

  function sendManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manual.trim()) return;
    sendScan(manual);
    setManual("");
  }

  function logoutAll() {
    void disconnect();
    setStaff(null);
    setStore(null);
    setStaffList([]);
    setPhase("store");
  }

  /* ---------- widoki ---------- */

  return (
    <main className="flex min-h-dvh flex-col bg-gradient-to-b from-emerald-50 via-slate-50 to-white">
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 py-3">
        <Link href="/" className="rounded-xl px-1 py-1">
          <Logo size="sm" />
        </Link>
        {phase === "scan" ? (
          <Btn variant="secondary" size="sm" onClick={() => disconnect()}>
            <Unlink className="h-4 w-4" /> Odłącz
          </Btn>
        ) : phase === "code" ? (
          <button onClick={() => setPhase("pin")} className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800">
            <ArrowLeft className="h-4 w-4" /> Zmień konto
          </button>
        ) : phase === "pin" ? (
          <button onClick={logoutAll} className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800">
            <LogOut className="h-4 w-4" /> Inny sklep
          </button>
        ) : null}
      </header>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-8">
        {phase === "loading" ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-slate-500">
            <Spinner /> Ładowanie…
          </div>
        ) : null}

        {phase === "store" ? (
          <div className="flex flex-1 flex-col justify-center">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-300/20">
              <div className="mb-5 flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <ScanBarcode className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-xl font-extrabold text-slate-900">Skaner na telefon</h1>
                  <p className="text-sm text-slate-500">Zaloguj się jak w sklepie: login, hasło i PIN.</p>
                </div>
              </div>
              <form onSubmit={submitLogin} className="flex flex-col gap-4">
                <Field label="Login sklepu">
                  <Input value={login} onChange={(e) => setLogin(e.target.value)} autoCapitalize="none" autoComplete="username" placeholder="np. demo" />
                </Field>
                <Field label="Hasło sklepu">
                  <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="••••••••" />
                </Field>
                {error ? <Alert tone="error">{error}</Alert> : null}
                <Btn type="submit" size="lg" disabled={busy || !login || !password}>
                  {busy ? <Spinner /> : null} Dalej
                </Btn>
                {backend?.mode === "local" ? (
                  <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
                    Tryb lokalny – sklep demo: <b>{DEMO_STORE.login}</b> / <b>{DEMO_STORE.password}</b>. PIN sprzedawcy: <b>2222</b>, menedżera: <b>1111</b>.
                  </div>
                ) : null}
                <p className="text-center text-xs text-slate-500">
                  W trybie lokalnym skaner łączy się z kasą otwartą w innej karcie tej samej przeglądarki. Przez internet (różne urządzenia) potrzebne są klucze Supabase.
                </p>
              </form>
            </div>
          </div>
        ) : null}

        {phase === "pin" && store ? (
          <div className="flex flex-1 flex-col gap-3 pt-2">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">PIN pracownika</h1>
              <p className="text-sm text-slate-500">
                Sklep: <b className="text-slate-700">{store.name}</b>
              </p>
            </div>
            <PinLogin
              store={store}
              staff={staffList}
              onSuccess={(s) => {
                setStaff(s);
                setCode("");
                setConnectError("");
                setPhase("code");
              }}
            />
          </div>
        ) : null}

        {phase === "code" && store && staff ? (
          <div className="flex flex-1 flex-col justify-center">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-300/20">
              <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-emerald-700">
                <Link2 className="h-4 w-4" /> Krok 3: połącz z kasą
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900">Wpisz kod z kasy</h1>
              <p className="mt-1 text-sm text-slate-500">
                Na iPadzie otwórz sprzedaż i dotknij przycisku <b>Skaner</b>. Przepisz 6-cyfrowy kod, który pokaże kasa.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void connect(code);
                }}
                className="mt-5 flex flex-col gap-4"
              >
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setConnectError("");
                  }}
                  placeholder="000000"
                  className="h-20 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 text-center font-mono text-4xl font-extrabold tracking-[0.35em] text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15"
                  autoFocus
                />
                {connectError ? <Alert tone="error">{connectError}</Alert> : null}
                <Btn type="submit" size="xl" disabled={connecting || code.length !== 6}>
                  {connecting ? <Spinner /> : <Link2 className="h-6 w-6" />} {connecting ? "Szukam kasy…" : "Połącz"}
                </Btn>
              </form>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {store.name} · {staff.name} ({ROLE_LABEL[staff.role]})
                </span>
                {backend?.mode === "local" ? (
                  <Link href="/kasa" target="_blank" className="font-semibold text-emerald-700 hover:underline">
                    Otwórz kasę w nowej karcie
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {phase === "scan" && posState ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-white">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Połączono z kasą
                </div>
                <div className="truncate text-xs text-slate-300">
                  {posState.storeName} · {staff?.name} ({staff ? ROLE_LABEL[staff.role] : ""})
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-white/10 px-3 py-1 font-mono text-sm font-bold tracking-wider">{code}</span>
            </div>

            {posState.qty > 1 ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                W kasie ustawiono <b>×{posState.qty}</b> sztuk. Pierwszy zeskanowany produkt doda {posState.qty} szt. (albo tyle, ile wybierzesz niżej).
              </div>
            ) : null}

            {/* kamera */}
            <div className="overflow-hidden rounded-3xl bg-slate-900 shadow-lg">
              <div className="relative aspect-[4/3] w-full">
                <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
                {!running ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center">
                    <Smartphone className="h-10 w-10 text-slate-500" />
                    <p className="text-sm text-slate-300">Skieruj kamerę na kod kreskowy produktu albo na kartę klienta.</p>
                    <Btn variant="amber" size="lg" onClick={start}>
                      <Camera className="h-5 w-5" /> Włącz kamerę
                    </Btn>
                  </div>
                ) : (
                  <>
                    <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.3)]" />
                    <button onClick={stop} className="absolute right-3 top-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-white">
                      <CameraOff className="h-3.5 w-3.5" /> Wyłącz kamerę
                    </button>
                  </>
                )}
              </div>
            </div>
            {camError ? <Alert tone="warn">{camError}</Alert> : null}

            {/* ilość sztuk na telefonie (jednorazowo, pierwszy skan) */}
            <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70">
              <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Ile sztuk dodać przy następnym skanie (raz)</div>
              <div className="flex flex-wrap gap-2">
                {QTY_CHOICES.map((q) => (
                  <button
                    key={q}
                    onClick={() => setMyQty(q)}
                    className={cx(
                      "h-11 min-w-12 cursor-pointer rounded-xl px-3 text-base font-extrabold transition active:scale-95",
                      myQty === q ? "bg-emerald-600 text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                  >
                    ×{q}
                  </button>
                ))}
              </div>
            </div>

            {/* ręczne wpisanie kodu */}
            <form onSubmit={sendManual} className="flex gap-2">
              <Input
                inputMode="numeric"
                value={manual}
                onChange={(e) => setManual(e.target.value.replace(/\D/g, "").slice(0, 14))}
                placeholder="Wpisz cyfry kodu kreskowego"
                className="font-mono"
              />
              <Btn type="submit" disabled={!manual}>
                <Send className="h-4 w-4" /> Wyślij
              </Btn>
            </form>

            {/* wyniki */}
            <div>
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">Ostatnie skany</div>
              {log.length === 0 ? (
                <div className="rounded-2xl bg-white p-4 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200/70">Zeskanuj pierwszy kod.</div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {log.map((l, i) => (
                    <li key={i} className={cx("flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow-sm", l.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-800")}>
                      {l.ok ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
                      {l.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Badge color="emerald">Krok 4</Badge> Skanuj do woli. Kasa dodaje produkty do paragonu.
              </span>
              <button onClick={() => disconnect()} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-slate-600 hover:text-rose-600">
                <Delete className="h-3.5 w-3.5" /> Zmień kod
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
