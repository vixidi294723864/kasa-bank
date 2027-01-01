"use client";

// Logowanie sklepu (login + hasło sklepu), a potem PIN pracownika. Po zalogowaniu przejście do kasy.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Store as StoreIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { PinLogin } from "@/components/PinLogin";
import { Alert, Btn, Field, Input, Spinner } from "@/components/ui";
import { getBackend, type Backend } from "@/lib/backend";
import { DEMO_STORE } from "@/lib/seed";
import { storeSession, staffSession } from "@/lib/session";
import type { Staff, Store } from "@/lib/types";

export default function StoreLoginPage() {
  const router = useRouter();
  const [backend, setBackend] = useState<Backend | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadStaff = useCallback(async (b: Backend, s: Store) => {
    const list = await b.listStaffPublic(s.id);
    const order = { owner: 0, manager: 1, seller: 2, viewer: 3 };
    list.sort((a, c) => order[a.role] - order[c.role]);
    setStaff(list);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const b = await getBackend();
      if (cancelled) return;
      setBackend(b);
      try {
        setStores(await b.listStores());
      } catch {
        setStores([]);
      }
      const savedId = storeSession.get();
      if (savedId) {
        const s = await b.getStore(savedId);
        if (cancelled) return;
        if (s && !s.blocked) {
          setStore(s);
          await loadStaff(b, s).catch(() => {
            if (!cancelled) setError("Nie udało się pobrać listy pracowników.");
          });
        } else {
          storeSession.clear();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadStaff]);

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
      storeSession.set(res.store);
      setStore(res.store);
      await loadStaff(backend, res.store);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zalogować.");
    } finally {
      setBusy(false);
    }
  }

  function changeStore() {
    storeSession.clear();
    setStore(null);
    setStaff([]);
  }

  function onPinSuccess(s: Staff) {
    if (!store) return;
    staffSession.set(store.id, s);
    router.push(s.role === "viewer" ? "/kasa?tab=raporty" : "/kasa");
  }

  return (
    <main className="flex min-h-dvh flex-col bg-gradient-to-b from-emerald-50 via-slate-50 to-white">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4">
        <Link href="/" className="rounded-xl px-2 py-1 hover:bg-white/70">
          <Logo />
        </Link>
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> Strona główna
        </Link>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-10">
        {!backend || !store ? (
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-xl shadow-slate-300/20">
              <div className="mb-6 flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <StoreIcon className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-2xl font-extrabold text-slate-900">Logowanie sklepu</h1>
                  <p className="text-sm text-slate-500">Użyj loginu i hasła sklepu od administratora.</p>
                </div>
              </div>

              {!backend ? (
                <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                  <Spinner /> Ładowanie…
                </div>
              ) : (
                <form onSubmit={submitLogin} className="flex flex-col gap-4">
                  <Field label="Wybierz sklep">
                    {stores.length > 0 ? (
                      <select
                        value={login}
                        onChange={(e) => setLogin(e.target.value)}
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="">— wybierz sklep —</option>
                        {stores.map((s) => (
                          <option key={s.id} value={s.login}>
                            {s.name} ({s.login})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        value={login}
                        onChange={(e) => setLogin(e.target.value)}
                        placeholder="np. demo"
                        autoCapitalize="none"
                        autoComplete="username"
                      />
                    )}
                  </Field>
                  <Field label="Hasło sklepu">
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                    />
                  </Field>
                  {error ? <Alert tone="error">{error}</Alert> : null}
                  <Btn type="submit" size="lg" disabled={busy || !login || !password} className="mt-1 w-full">
                    {busy ? <Spinner /> : null} Zaloguj się <ArrowRight className="h-5 w-5" />
                  </Btn>
                  {backend.mode === "local" ? (
                    <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
                      <b className="text-slate-800">Tryb lokalny – sklep demo:</b> login <b>{DEMO_STORE.login}</b>, hasło{" "}
                      <b>{DEMO_STORE.password}</b>. PIN właściciela to <b>0000</b>.
                    </div>
                  ) : null}
                </form>
              )}
            </div>
            <p className="mt-4 text-center text-sm text-slate-500">
              Masz skaner na telefonie?{" "}
              <Link href="/skaner" className="font-semibold text-emerald-700 hover:underline">
                Otwórz /skaner
              </Link>
            </p>
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">Kto pracuje na kasie?</h1>
                <p className="text-slate-500">
                  Sklep: <b className="text-slate-700">{store.name}</b>
                </p>
              </div>
              <Btn variant="secondary" onClick={changeStore}>
                <ArrowLeft className="h-4 w-4" /> Inny sklep
              </Btn>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <PinLogin
              store={store}
              staff={staff}
              onSuccess={onPinSuccess}
              hint={backend.mode === "local" ? "PIN-y demo: właściciel 0000, menedżer 1111, sprzedawca 2222, podgląd raportów 3333." : undefined}
            />
          </div>
        )}
      </div>
    </main>
  );
}
