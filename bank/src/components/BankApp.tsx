"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Landmark, LogOut, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { Alert, Badge, Btn, Card, Field, Input, cx } from "./ui";
import { ClientView } from "./ClientView";
import { TellerView } from "./TellerView";
import { ManagerView } from "./ManagerView";
import type { Actor } from "./ctx";
import { BankWriteConflict, loadBankState, saveBankState, loadKasaStaff } from "@/lib/db";
import {
  bankNow,
  clientAccounts,
  ensureBankExtras,
  loginAdmin,
  SPEED_LABEL,
  syncKasaStaff,
  loginClient,
  loginClientPin,
  loginStaff,
  runAutomation,
  type BankState,
} from "@/lib/bank";
import { buildInitialState } from "@/lib/initial";
import { fmtPln } from "@/lib/format";
import type { BankCtx } from "./ctx";

async function latest(initialize = false) {
  const snapshot = await loadBankState();
  const saved = snapshot?.data;
  if (!saved && !initialize) throw Error("Brak aktualnego zapisu banku. Odśwież stronę.");
  const s = saved ?? buildInitialState();
  const before = JSON.stringify(saved);
  ensureBankExtras(s);
  const kasa = await loadKasaStaff().catch(() => null);
  if (kasa) syncKasaStaff(s, kasa.staff, kasa.stores, bankNow(s));
  runAutomation(s);
  return { s, revision: snapshot?.updated_at ?? null, changed: before !== JSON.stringify(s) };
}

type Notice = { tone: "info" | "error" | "success"; text: string } | null;

function clientActor(s: BankState, id: string): Actor | null {
  const c = s.clients.find((x) => x.id === id);
  return c ? { type: "client", id: c.id, name: c.name, role: "client", storeOwner: c.kasaRole === "owner" } : null;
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
  const [selected, setSelected] = useState("");
  const [real, setReal] = useState(() => new Date());
  const pending = useRef(false);
  const refresh = useCallback(async (showSpinner: boolean) => {
    if (pending.current) return;
    pending.current = true;
    if (showSpinner) setLoading(true);
    try {
      const { s, changed, revision } = await latest(true);
      if (changed) await saveBankState(s, revision);
      setState(s);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Błąd połączenia.");
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh(true);
    const timer = setInterval(() => void refresh(false), 15000);
    const tick = setInterval(() => setReal(new Date()), 1000);
    return () => {
      clearInterval(timer);
      clearInterval(tick);
    };
  }, [refresh]);
  const run: BankCtx["run"] = async (fn) => {
    if (pending.current) {
      setNotice({ tone: "info", text: "Trwa odświeżanie. Spróbuj ponownie." });
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const { s, revision } = await latest();
      if (actor?.type === "client") {
        const c = s.clients.find((x) => x.id === actor.id);
        if (!c || !clientAccounts(s, c).some((a) => a.id === activeAccountId && a.status !== "closed"))
          throw Error("Brak dostępu do rachunku.");
      }
      const msg = await fn(s, bankNow(s));
      await saveBankState(s, revision);
      setState(s);
      setLoadError("");
      setNotice({ tone: "success", text: msg });
    } catch (e) {
      if (e instanceof BankWriteConflict) {
        const snapshot = await loadBankState().catch(() => null);
        if (snapshot) {
          ensureBankExtras(snapshot.data);
          setState(snapshot.data);
        }
      }
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Błąd operacji." });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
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
    return (
      <LoginScreen
        state={state}
        onLogin={(a, id) => {
          setSelected(id ?? "");
          setActor(a);
        }}
      />
    );
  }

  const client = actor.type === "client" ? state.clients.find((c) => c.id === actor.id) : undefined;
  const accounts = client ? clientAccounts(state, client).filter((a) => a.status !== "closed") : [];
  const active =
    actor.type === "client"
      ? (accounts.find((a) => a.id === selected) ?? accounts[0])
      : state.accounts.find((a) => a.ownerType === "bank");
  const activeAccountId = active?.id ?? "";
  const now = bankNow(state, real);
  const ctx = { state, actor, run, busy, accounts, activeAccountId, setActiveAccountId: setSelected, now };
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
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                bank do nauki i zabawy
              </div>
            </div>
          </div>
          <div className="order-last text-right text-xs text-slate-600 sm:order-none">
            {now.toLocaleString("pl-PL")} · {SPEED_LABEL(state.clock.speed)}
          </div>
          <div className="order-last flex w-full flex-wrap items-center gap-2 md:order-none md:w-auto">
            <Badge color={actor.role === "client" ? "blue" : actor.role === "manager" ? "red" : "amber"}>
              {actor.role === "admin"
                ? "Administrator"
                : actor.role === "client"
                  ? "Klient"
                  : actor.role === "manager"
                    ? "Menedżer"
                    : "Pracownik banku"}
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
              disabled={busy}
              variant="secondary"
              onClick={() => {
                setActor(null);
                setNotice(null);
              }}
            >
              <LogOut className="h-4 w-4" /> Wyloguj
            </Btn>
          </div>
          <div className="ml-auto max-w-[55%] text-right text-xs text-slate-600">
            <div className="truncate">{actor.type === "client" ? active?.name : "Rachunek banku"}</div>
            <strong className="text-base text-red-700">{active ? fmtPln(active.balance) : "Brak konta"}</strong>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 pt-4">
        {loadError && <Alert tone="error">{loadError}</Alert>}
        {notice ? (
          <div
            role="status"
            className="fixed bottom-3 left-1/2 z-30 flex max-h-40 w-11/12 max-w-xl -translate-x-1/2 items-start gap-2 overflow-auto rounded-xl bg-white p-2 shadow-lg"
          >
            <div
              className={cx(
                "flex-1 rounded-xl border px-4 py-3 text-sm font-semibold",
                notice.tone === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800",
              )}
            >
              {notice.text}
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="mt-1 cursor-pointer text-xs font-bold text-slate-400 hover:text-slate-600"
            >
              Zamknij
            </button>
          </div>
        ) : null}
        {actor.type === "client" ? (
          <ClientView key={activeAccountId} ctx={ctx} />
        ) : actor.role === "teller" ? (
          <TellerView key={actor.id} ctx={ctx} />
        ) : (
          <ManagerView key={actor.id} ctx={ctx} />
        )}
      </main>
    </div>
  );
}

function LoginScreen({ state, onLogin }: { state: BankState; onLogin: (a: Actor, accountId?: string) => void }) {
  const [role, setRole] = useState<"client" | "staff" | "manager" | "admin" | "business">("client");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");

  function submit() {
    setErr("");
    try {
      if (role === "admin") {
        const a = loginAdmin(state, email, password);
        onLogin({ type: "admin", role: "admin", name: a.name, id: a.id });
      } else if (role === "client" || role === "business") {
        const usePin = pin.trim().length > 0 && !email.trim();
        const c = usePin ? loginClientPin(state, pin) : loginClient(state, email, password);
        const a = clientActor(state, c.id);
        if (!a) throw new Error("Nie znaleziono klienta.");
        if (role === "business") {
          const account = clientAccounts(state, c).find((x) => x.kind === "business" && x.status !== "closed");
          if (!account) throw Error("Brak rachunku firmowego.");
          onLogin(a, account.id);
        } else onLogin(a);
      } else {
        const st = loginStaff(state, pin);
        const a = staffActor(state, st.id);
        if (!a) throw new Error("Nie znaleziono pracownika.");
        if (role === "manager" && a.role !== "manager")
          throw new Error("Ten PIN należy do pracownika. Wybierz „Pracownik banku”.");
        if (role === "staff" && a.role !== "teller")
          throw new Error("Ten PIN należy do menedżera. Wybierz „Menedżer”.");
        onLogin(a);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Nie udało się zalogować.");
    }
  }

  const roles: {
    id: "client" | "staff" | "manager" | "admin" | "business";
    label: string;
    icon: React.ReactNode;
    desc: string;
  }[] = [
    {
      id: "client",
      label: "Klient",
      icon: <UserRound className="h-5 w-5" />,
      desc: "Konta, karty, przelewy, kod, lokaty, kredyty",
    },
    { id: "business", label: "Firma", icon: <Landmark />, desc: "Właściciel firmy lub sklepu · faktury i zlecenia" },
    { id: "admin", label: "Administrator", icon: <ShieldCheck />, desc: "Zarządzanie bankiem i personelem" },
    {
      id: "staff",
      label: "Pracownik banku",
      icon: <ShieldCheck className="h-5 w-5" />,
      desc: "Obsługa klientów, gotówka, wnioski kredytowe, terminal",
    },
    {
      id: "manager",
      label: "Menedżer",
      icon: <Landmark className="h-5 w-5" />,
      desc: "Decyzje kredytowe, statystyki, wynagrodzenia, podatki",
    },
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
            <p className="text-sm font-medium text-slate-500">
              Symulator banku do nauki i zabawy. Wybierz rolę i zaloguj się.
            </p>
          </div>
        </div>

        <div className="grid gap-4 mx-auto max-w-xl">
          <Card className="p-5">
            <div className="space-y-2">
              {roles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setRole(r.id);
                    setEmail("");
                    setPassword("");
                    setErr("");
                    setPin("");
                  }}
                  className={cx(
                    "flex w-full cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition",
                    role === r.id
                      ? "border-red-500 bg-red-50 ring-4 ring-red-500/10"
                      : "border-slate-200 bg-white hover:bg-slate-50",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                      role === r.id ? "bg-red-600 text-white" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {r.icon}
                  </span>
                  <span>
                    <span className="block text-base font-extrabold text-slate-900">{r.label}</span>
                    <span className="block text-xs text-slate-500">{r.desc}</span>
                  </span>
                </button>
              ))}
            </div>

            <div
              className="mt-5 space-y-3"
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target instanceof HTMLInputElement) submit();
              }}
            >
              {err ? <Alert tone="error">{err}</Alert> : null}
              {role !== "staff" && role !== "manager" ? (
                <>
                  <Field label={role === "admin" ? "Login" : "E-mail"}>
                    <Input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
                  </Field>
                  <Field label="Hasło">
                    <Input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="hasło"
                      type="password"
                      autoComplete="off"
                    />
                  </Field>
                  {role !== "admin" && (
                    <>
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                        <span className="h-px flex-1 bg-slate-200" /> albo PIN{" "}
                        <span className="h-px flex-1 bg-slate-200" />
                      </div>
                      <Field label="PIN klienta (wpisz PIN i zostaw e-mail pusty)">
                        <Input
                          type="password"
                          value={pin}
                          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                          placeholder="np. 1234"
                          inputMode="numeric"
                          className="font-mono text-lg tracking-widest"
                        />
                      </Field>
                    </>
                  )}
                </>
              ) : (
                <Field label="PIN pracownika banku">
                  <Input
                    type="password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    inputMode="numeric"
                    className="font-mono text-lg tracking-widest"
                  />
                </Field>
              )}
              <Btn className="w-full" size="lg" onClick={submit}>
                Zaloguj się
              </Btn>
              <p className="text-xs text-slate-500">
                Konto pracownika i menedżera nie ma pieniędzy. Służy do obsługi banku i wypłaty wynagrodzeń pracowników
                banku.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
