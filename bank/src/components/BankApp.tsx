"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Landmark, LogOut, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { Alert, Badge, Btn, Card, Field, Input, cx } from "./ui";
import { ClientView } from "./ClientView";
import { TellerView } from "./TellerView";
import { ManagerView } from "./ManagerView";
import type { Actor } from "./ctx";
import { bankNow, clientAccounts, SPEED_LABEL, type BankState } from "@/lib/bank";
import { fmtPln } from "@/lib/format";
import type { BankCtx } from "./ctx";
type Result = { state: BankState; actor: Actor; message: string };
async function request(body: object): Promise<Result> {
  const res = await fetch("/api/bank", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}
export function BankApp() {
  const [data, setData] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [real, setReal] = useState(() => new Date());
  const [loadError, setLoadError] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const pending = useRef(false);
  const refresh = useCallback(async (_spinner: boolean) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      setData(await request({ action: "refresh" }));
      setLoadError("");
    } catch (e) {
      if (e instanceof Error && "status" in e && e.status === 401) setData(null);
      else setLoadError("Odświeżenie danych nie powiodło się.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (!data) return;
    const timer = setInterval(() => void refresh(false), 15000);
    const tick = setInterval(() => setReal(new Date()), 1000);
    return () => {
      clearInterval(timer);
      clearInterval(tick);
    };
  }, [!!data, refresh]);
  if (!data)
    return (
      <LoginScreen
        onLogin={(result, firm) => {
          setSelected(firm ? (result.state.accounts.find((a) => a.kind === "business")?.id ?? "") : "");
          setData(result);
          setNotice(null);
          setLoadError("");
        }}
      />
    );
  const { actor, state } = data;
  const loading = busy;
  const run: BankCtx["run"] = async (fn) => {
    if (pending.current) {
      setNotice({ tone: "error", text: "Trwa odświeżanie. Spróbuj ponownie." });
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const command = await fn(state, bankNow(state));
      const body = { action: "run", id: crypto.randomUUID(), command };
      const result = await request(body).catch((e) => {
        if (e instanceof TypeError || (e instanceof Error && "status" in e && (e.status === 409 || e.status === 503)))
          return request(body);
        throw e;
      });
      setData(result);
      setNotice({ tone: "success", text: result.message });
    } catch (e) {
      if (e instanceof Error && "status" in e) {
        if (e.status === 401) setData(null);
        if (e.status === 409)
          await request({ action: "refresh" })
            .then(setData)
            .catch(() => setData(null));
      }
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Błąd operacji." });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const client = actor.type === "client" ? state.clients.find((c) => c.id === actor.id) : undefined;
  const accounts = client ? clientAccounts(state, client).filter((a) => a.status !== "closed" && a.kind !== "savings") : [];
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
            {data.actor.type === "client" ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"
                  title="Powiadomienia"
                  aria-label="Powiadomienia"
                >
                  <Bell className="h-4 w-4" />
                  {(() => {
                    const unread = (data.state.notifications ?? []).filter((n) => n.clientId === data.actor.id && !n.read).length;
                    if (unread <= 0) return null;
                    return (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                        {unread > 99 ? "99+" : unread}
                      </span>
                    );
                  })()}
                </button>
                {notifOpen ? (
                  <div className="absolute right-0 top-11 z-40 w-80 max-h-96 overflow-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
                    {(() => {
                      const list = (data.state.notifications ?? []).filter((n) => n.clientId === data.actor.id).slice(0, 20);
                      const unread = list.filter((n) => !n.read).length;
                      return (
                        <>
                          <div className="flex items-center justify-between px-2 py-1.5">
                            <span className="text-sm font-extrabold text-slate-900">Powiadomienia {unread > 0 ? `· ${unread} nowych` : ""}</span>
                            <button
                              type="button"
                              disabled={unread === 0}
                              onClick={() => void run(() => ({ name: "markAllNotificationsRead", input: {} } as any))}
                              className="text-xs font-bold text-red-600 disabled:opacity-40"
                            >
                              Oznacz wszystkie
                            </button>
                          </div>
                          {list.length === 0 ? (
                            <div className="px-2 py-4 text-sm text-slate-500">Brak powiadomień.</div>
                          ) : (
                            <ul className="divide-y divide-slate-100">
                              {list.map((n) => (
                                <li key={n.id} className="flex items-start justify-between gap-2 px-2 py-2 text-sm">
                                  <div>
                                    <div className={cx("font-bold", !n.read && "text-red-700")}>{!n.read ? "Nowe · " : ""}{n.title}</div>
                                    <div className="text-xs text-slate-500">{n.body}</div>
                                  </div>
                                  {!n.read ? (
                                    <button
                                      type="button"
                                      onClick={() => void run(() => ({ name: "markNotificationRead", input: { id: n.id } } as any))}
                                      className="shrink-0 text-xs font-bold text-red-600"
                                    >
                                      Przeczytane
                                    </button>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      );
                    })()}
                  </div>
                ) : null}
              </div>
            ) : null}
            <Btn
              size="sm"
              disabled={busy}
              variant="secondary"
              onClick={async () => {
                if (pending.current) return;
                pending.current = true;
                setBusy(true);
                try {
                  await request({ action: "logout" });
                  setData(null);
                  setNotice(null);
                } catch {
                  setNotice({ tone: "error", text: "Wylogowanie nie powiodło się. Spróbuj ponownie." });
                } finally {
                  pending.current = false;
                  setBusy(false);
                }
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

function LoginScreen({ onLogin }: { onLogin: (result: Result, firm: boolean) => void }) {
  const [role, setRole] = useState<"client" | "staff" | "manager" | "admin" | "business">("client");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [emails, setEmails] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/bank", { method: "GET" })
      .then((r) => r.json())
      .then((d) => Array.isArray(d.emails) && setEmails(d.emails))
      .catch(() => setEmails([]));
  }, []);

  async function submit() {
    setErr("");
    try {
      onLogin(await request({ action: "login", role, email, password, pin }), role === "business");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Błąd logowania.");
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
                    <Input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" list="bank-emails" />
                    <datalist id="bank-emails">
                      {emails.map((e) => (
                        <option key={e} value={e} />
                      ))}
                    </datalist>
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
