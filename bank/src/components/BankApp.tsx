"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Landmark, LogOut, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { Alert, Badge, Btn, Card, Field, Input, cx } from "./ui";
import { ClientView } from "./ClientView";
import { TellerView } from "./TellerView";
import { ManagerView } from "./ManagerView";
import type { Actor } from "./ctx";
import { loadBankState, saveBankState } from "@/lib/db";
import { loginClient, loginClientPin, loginStaff, runAutomation, type BankState } from "@/lib/bank";
import { buildSeedState } from "@/lib/seed";

type Notice = { tone: "info" | "error" | "success"; text: string } | null;

function clientActor(s: BankState, id: string): Actor | null {
  const c = s.clients.find((x) => x.id === id);
  return c ? { type: "client", id: c.id, name: c.name, role: "client" } : null;
}

function staffActor(s: BankState, id: string): Actor | null {
  const st = s.staff.find((x) => x.id === id);
  return st ? { type: "staff", id: st.id, name: st.name, role: st.role } : null;
}

export function BankApp() {
  const [state, setState] = useState<BankState | null>(null);
  const [actor, setActor] = useState<Actor | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const stateRef = useRef<BankState | null>(null);
  stateRef.current = state;

  const refresh = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    try {
      let s = await loadBankState();
      if (!s) {
        s = buildSeedState();
        runAutomation(s);
        await saveBankState(s);
      } else {
        const before = JSON.stringify(s);
        runAutomation(s);
        if (JSON.stringify(s) !== before) await saveBankState(s);
      }
      setState(s);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Nie udało się połączyć z bankiem.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    const t = window.setInterval(() => void refresh(false), 15000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const run = useCallback(async (fn: (s: BankState) => string | Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try {
      let work: BankState;
      try {
        work = (await loadBankState()) ?? structuredClone(stateRef.current ?? buildSeedState());
      } catch {
        work = structuredClone(stateRef.current ?? buildSeedState());
      }
      runAutomation(work);
      const msg = await fn(work);
      await saveBankState(work);
      setState(work);
      setNotice({ tone: "success", text: msg });
    } catch (e) {
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Nie udało się wykonać operacji." });
    } finally {
      setBusy(false);
    }
  }, [busy]);

  if (loading && !state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500">
        <RefreshCw className="mr-2 h-5 w-5 animate-spin" /> Wczytuję BankSawrk…
      </div>
    );
  }

  if (loadError && !state) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Alert tone="error">{loadError}</Alert>
        <div className="mt-4">
          <Btn onClick={() => void refresh(true)}>Spróbuj ponownie</Btn>
        </div>
      </div>
    );
  }

  if (!state) return null;

  if (!actor) {
    return <LoginScreen state={state} onLogin={setActor} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <header className="sticky top-0 z-20 border-b border-red-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm shadow-red-600/30">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <div className="text-lg font-extrabold leading-tight tracking-tight text-slate-900">
                Bank<span className="text-red-600">Sawrk</span>
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">bank do nauki i zabawy</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge color={actor.role === "client" ? "blue" : actor.role === "manager" ? "red" : "amber"}>
              {actor.role === "client" ? "Klient" : actor.role === "manager" ? "Menedżer" : "Pracownik banku"}
            </Badge>
            <span className="text-sm font-bold text-slate-800">{actor.name}</span>
            <button
              type="button"
              onClick={() => void refresh(false)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"
              title="Odśwież dane"
              aria-label="Odśwież dane"
            >
              <RefreshCw className={cx("h-4 w-4", loading && "animate-spin")} />
            </button>
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                setActor(null);
                setNotice(null);
              }}
            >
              <LogOut className="h-4 w-4" /> Wyloguj
            </Btn>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 pt-4">
        {notice ? (
          <div className="flex items-start justify-between gap-3">
            <div className={cx("flex-1 rounded-xl border px-4 py-3 text-sm font-semibold", notice.tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
              {notice.text}
            </div>
            <button type="button" onClick={() => setNotice(null)} className="mt-1 cursor-pointer text-xs font-bold text-slate-400 hover:text-slate-600">
              Zamknij
            </button>
          </div>
        ) : null}
        {actor.type === "client" ? (
          <ClientView key={actor.id} ctx={{ state, actor, run, busy }} />
        ) : actor.role === "teller" ? (
          <TellerView key={actor.id} ctx={{ state, actor, run, busy }} />
        ) : (
          <ManagerView key={actor.id} ctx={{ state, actor, run, busy }} />
        )}
      </main>
    </div>
  );
}

function LoginScreen({ state, onLogin }: { state: BankState; onLogin: (a: Actor) => void }) {
  const [role, setRole] = useState<"client" | "staff" | "manager">("client");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");

  function submit() {
    setErr("");
    try {
      if (role === "client") {
        const usePin = pin.trim().length > 0 && !email.trim();
        const c = usePin ? loginClientPin(state, pin) : loginClient(state, email, password);
        const a = clientActor(state, c.id);
        if (!a) throw new Error("Nie znaleziono klienta.");
        onLogin(a);
      } else {
        const st = loginStaff(state, pin);
        const a = staffActor(state, st.id);
        if (!a) throw new Error("Nie znaleziono pracownika.");
        if (role === "manager" && a.role !== "manager") throw new Error("Ten PIN należy do pracownika. Wybierz „Pracownik banku”.");
        if (role === "staff" && a.role !== "teller") throw new Error("Ten PIN należy do menedżera. Wybierz „Menedżer”.");
        onLogin(a);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Nie udało się zalogować.");
    }
  }

  const roles: { id: "client" | "staff" | "manager"; label: string; icon: React.ReactNode; desc: string }[] = [
    { id: "client", label: "Klient", icon: <UserRound className="h-5 w-5" />, desc: "Konta, karty, przelewy, kod, lokaty, kredyty" },
    { id: "staff", label: "Pracownik banku", icon: <ShieldCheck className="h-5 w-5" />, desc: "Obsługa klientów, gotówka, wnioski kredytowe, terminal" },
    { id: "manager", label: "Menedżer", icon: <Landmark className="h-5 w-5" />, desc: "Decyzje kredytowe, statystyki, wynagrodzenia, podatki" },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-red-50 via-white to-white">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-600 text-white shadow-md shadow-red-600/30">
            <Landmark className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
              Bank<span className="text-red-600">Sawrk</span>
            </h1>
            <p className="text-sm font-medium text-slate-500">Symulator banku do nauki i zabawy. Wybierz rolę i zaloguj się.</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <Card className="p-5">
            <div className="space-y-2">
              {roles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setRole(r.id);
                    setErr("");
                    setPin("");
                  }}
                  className={cx(
                    "flex w-full cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition",
                    role === r.id ? "border-red-500 bg-red-50 ring-4 ring-red-500/10" : "border-slate-200 bg-white hover:bg-slate-50",
                  )}
                >
                  <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", role === r.id ? "bg-red-600 text-white" : "bg-slate-100 text-slate-600")}>
                    {r.icon}
                  </span>
                  <span>
                    <span className="block text-base font-extrabold text-slate-900">{r.label}</span>
                    <span className="block text-xs text-slate-500">{r.desc}</span>
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-5 space-y-3">
              {err ? <Alert tone="error">{err}</Alert> : null}
              {role === "client" ? (
                <>
                  <Field label="E-mail">
                    <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="anna@bank.pl" autoComplete="off" />
                  </Field>
                  <Field label="Hasło">
                    <Input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="hasło" type="password" autoComplete="off" />
                  </Field>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" /> albo PIN demo <span className="h-px flex-1 bg-slate-200" />
                  </div>
                  <Field label="PIN klienta (wpisz PIN i zostaw e-mail pusty)">
                    <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="np. 1234" inputMode="numeric" className="font-mono text-lg tracking-widest" />
                  </Field>
                </>
              ) : (
                <Field label="PIN pracownika banku">
                  <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder={role === "manager" ? "np. 2002" : "np. 1001"} inputMode="numeric" className="font-mono text-lg tracking-widest" onKeyDown={(e) => e.key === "Enter" && submit()} />
                </Field>
              )}
              <Btn className="w-full" size="lg" onClick={submit}>
                Zaloguj się
              </Btn>
              <p className="text-xs text-slate-500">
                Konto pracownika i menedżera nie ma pieniędzy. Służy do obsługi banku i wypłaty wynagrodzeń pracowników banku.
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-3 text-sm font-extrabold text-slate-900">Dane demo</div>
            <div className="space-y-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Klienci (e-mail / hasło / PIN)</div>
                <ul className="space-y-1 text-slate-700">
                  <li><b>Anna Nowak</b> · anna@bank.pl · anna123 · PIN 1234</li>
                  <li><b>Jan Kowalski</b> · jan@bank.pl · jan123 · PIN 2345</li>
                  <li><b>Maria Wiśniewska</b> · maria@bank.pl · maria123 · PIN 3456</li>
                </ul>
                <div className="mt-1 text-xs text-slate-500">PIN klienta potwierdza też płatność kodem.</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Pracownicy banku (PIN)</div>
                <ul className="space-y-1 text-slate-700">
                  <li><b>Marek Kasjer</b> – pracownik · PIN 1001</li>
                  <li><b>Ola Bankowa</b> – pracownik · PIN 1002</li>
                  <li><b>Ewa Kierownik</b> – menedżer · PIN 2002</li>
                </ul>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Karty (PIN karty)</div>
                <ul className="space-y-1 text-slate-700">
                  <li>Anna · 5160 0000 1111 2222 · PIN 4321</li>
                  <li>Jan · 5160 0000 3333 4444 · PIN 5432</li>
                  <li>Maria · 5160 0000 5555 6666 · PIN 6543</li>
                </ul>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                Konto firmowe sklepu: <span className="font-mono">12 1020 0001 0000 0000 0000 0505</span> (do przelewów i płatności kodem).
                Konto firmowe klientki Marii: <span className="font-mono">…0404</span>. Konto Anny: <span className="font-mono">…0101</span>, Jana: <span className="font-mono">…0202</span>.
                Pełne numery są w zakładce „Konta i karty” po zalogowaniu.
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
