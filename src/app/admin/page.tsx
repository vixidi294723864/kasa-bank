"use client";

import SystemAdmin from "@/components/kasa-pin/SystemAdmin";
import {pinMode} from "@/components/kasa-pin/request";

// Panel administratora systemu: logowanie konta admina i zarządzanie sklepami (login, hasło, blokada).
import Link from "next/link";
import { ArrowLeft, Ban, CheckCircle2, KeyRound, Lock, Pencil, Plus, ShieldCheck, Store as StoreIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { Alert, Badge, Btn, Card, Field, Input, Modal, Spinner } from "@/components/ui";
import { createStore, getBackend, type Backend } from "@/lib/backend";
import { hashSecret } from "@/lib/hash";
import { DEMO_ADMIN } from "@/lib/seed";
import { adminSession } from "@/lib/session";
import { SEED_PRODUCT_COUNT } from "@/lib/store-seed";
import type { Store } from "@/lib/types";

interface StoreForm {
  id?: string;
  name: string;
  address: string;
  login: string;
  password: string;
  pointsPercent: string;
  paperWidth: 58 | 80;
}

const EMPTY_FORM: StoreForm = { name: "", address: "", login: "", password: "", pointsPercent: "5", paperWidth: 58 };

function LegacyAdminPage() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [authed, setAuthed] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [stores, setStores] = useState<Store[]>([]);
  const [form, setForm] = useState<StoreForm | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [pwStore, setPwStore] = useState<Store | null>(null);
  const [newPw, setNewPw] = useState("");
  const [pwError, setPwError] = useState("");

  const [adminPwOpen, setAdminPwOpen] = useState(false);
  const [oldAdminPw, setOldAdminPw] = useState("");
  const [newAdminPw, setNewAdminPw] = useState("");
  const [adminPwError, setAdminPwError] = useState("");
  const [adminPwOk, setAdminPwOk] = useState("");

  const [notice, setNotice] = useState("");

  const refresh = useCallback(async (b: Backend) => {
    const list = await b.listStores();
    list.sort((a, c) => a.createdAt.localeCompare(c.createdAt));
    setStores(list);
  }, []);

  useEffect(() => {
    (async () => {
      const b = await getBackend();
      setBackend(b);
      if (adminSession.get()) {
        setAuthed(true);
        await refresh(b);
      }
    })();
  }, [refresh]);

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setBusy(true);
    setError("");
    try {
      const admin = await backend.adminLogin(login, password);
      if (!admin) {
        setError("Błędny login lub hasło administratora.");
        return;
      }
      adminSession.set();
      setAuthed(true);
      setPassword("");
      await refresh(backend);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd logowania.");
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    adminSession.clear();
    setAuthed(false);
    setStores([]);
  }

  function openAdd() {
    setFormError("");
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(s: Store) {
    setFormError("");
    setForm({
      id: s.id,
      name: s.name,
      address: s.address,
      login: s.login,
      password: "",
      pointsPercent: String(s.pointsPercent),
      paperWidth: s.paperWidth,
    });
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!backend || !form) return;
    setFormError("");
    const pct = Number(form.pointsPercent.replace(",", "."));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setFormError("Procent punktów musi być liczbą od 0 do 100.");
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        const prev = stores.find((s) => s.id === form.id);
        if (!prev) throw new Error("Nie znaleziono sklepu.");
        const newLogin = form.login.trim();
        if (stores.some((s) => s.id !== prev.id && s.login.toLowerCase() === newLogin.toLowerCase())) {
          throw new Error("Taki login sklepu już istnieje.");
        }
        if (!/^[a-zA-Z0-9._-]{3,}$/.test(newLogin)) throw new Error("Login sklepu: min. 3 znaki (litery, cyfry, . _ -).");
        if (form.password && form.password.length < 4) throw new Error("Nowe hasło musi mieć min. 4 znaki.");
        await backend.updateStore({
          ...prev,
          name: form.name.trim(),
          address: form.address.trim(),
          login: newLogin,
          passwordHash: form.password ? hashSecret(form.password) : prev.passwordHash,
          pointsPercent: pct,
          paperWidth: form.paperWidth,
        });
        setNotice(`Zapisano zmiany w sklepie „${form.name.trim()}”.`);
      } else {
        const store = await createStore(backend, {
          name: form.name,
          address: form.address,
          login: form.login,
          password: form.password,
          pointsPercent: pct,
          paperWidth: form.paperWidth,
        });
        setNotice(
          `Utworzono sklep „${store.name}” (login: ${store.login}). Konto właściciela ma PIN 0000, a sklep ma ${SEED_PRODUCT_COUNT} produktów demo.`,
        );
      }
      setForm(null);
      await refresh(backend);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Nie udało się zapisać.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleBlocked(s: Store) {
    if (!backend) return;
    await backend.updateStore({ ...s, blocked: !s.blocked });
    setNotice(s.blocked ? `Odblokowano sklep „${s.name}”.` : `Zablokowano sklep „${s.name}”.`);
    await refresh(backend);
  }

  async function saveStorePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!backend || !pwStore) return;
    if (newPw.length < 4) {
      setPwError("Hasło musi mieć min. 4 znaki.");
      return;
    }
    await backend.updateStore({ ...pwStore, passwordHash: hashSecret(newPw) });
    setNotice(`Zmieniono hasło sklepu „${pwStore.name}”.`);
    setPwStore(null);
    setNewPw("");
    await refresh(backend);
  }

  async function saveAdminPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setAdminPwError("");
    setAdminPwOk("");
    if (newAdminPw.length < 6) {
      setAdminPwError("Nowe hasło administratora musi mieć min. 6 znaków.");
      return;
    }
    const ok = await backend.changeAdminPassword(oldAdminPw, newAdminPw);
    if (!ok) {
      setAdminPwError("Stare hasło jest nieprawidłowe.");
      return;
    }
    setAdminPwOk("Hasło administratora zostało zmienione.");
    setOldAdminPw("");
    setNewAdminPw("");
  }

  return (
    <main className="flex min-h-dvh flex-col bg-gradient-to-b from-slate-100 to-slate-50">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4">
        <Link href="/" className="rounded-xl px-2 py-1 hover:bg-white/70">
          <Logo />
        </Link>
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> Strona główna
        </Link>
      </header>

      <div className="mx-auto w-full max-w-6xl flex-1 px-5 pb-12">
        {!authed ? (
          <div className="mx-auto flex max-w-md flex-col justify-center pt-6">
            <Card className="p-7">
              <div className="mb-6 flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-900 text-white">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-2xl font-extrabold text-slate-900">Administrator systemu</h1>
                  <p className="text-sm text-slate-500">Zarządzaj sklepami: loginy, hasła, blokada.</p>
                </div>
              </div>
              {!backend ? (
                <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                  <Spinner /> Ładowanie…
                </div>
              ) : (
                <form onSubmit={submitLogin} className="flex flex-col gap-4">
                  <Field label="Login administratora">
                    <Input value={login} onChange={(e) => setLogin(e.target.value)} autoCapitalize="none" placeholder="admin" />
                  </Field>
                  <Field label="Hasło">
                    <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
                  </Field>
                  {error ? <Alert tone="error">{error}</Alert> : null}
                  <Btn type="submit" size="lg" variant="dark" disabled={busy || !login || !password}>
                    {busy ? <Spinner /> : null} Zaloguj się
                  </Btn>
                  {backend.mode === "local" ? (
                    <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
                      Tryb lokalny – domyślne konto: <b>{DEMO_ADMIN.login}</b> / <b>{DEMO_ADMIN.password}</b>. Zmień hasło po
                      pierwszym zalogowaniu.
                    </div>
                  ) : null}
                </form>
              )}
            </Card>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-3xl font-extrabold text-slate-900">Sklepy w systemie</h1>
                <p className="text-slate-500">Każdy sklep ma własny login, hasło i oddzielne dane.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="secondary" onClick={() => { setAdminPwOpen(true); setAdminPwOk(""); setAdminPwError(""); }}>
                  <KeyRound className="h-4 w-4" /> Hasło administratora
                </Btn>
                <Btn variant="dark" onClick={logout}>
                  Wyloguj
                </Btn>
                <Btn onClick={openAdd}>
                  <Plus className="h-5 w-5" /> Dodaj sklep
                </Btn>
              </div>
            </div>

            {notice ? <Alert tone="success">{notice}</Alert> : null}

            <div className="grid gap-4 md:grid-cols-2">
              {stores.map((s) => (
                <Card key={s.id} className="flex flex-col gap-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${s.blocked ? "bg-rose-50 text-rose-500" : "bg-emerald-50 text-emerald-700"}`}>
                        <StoreIcon className="h-6 w-6" />
                      </div>
                      <div>
                        <div className="text-lg font-bold text-slate-900">{s.name}</div>
                        <div className="text-sm text-slate-500">{s.address || "brak adresu"}</div>
                      </div>
                    </div>
                    {s.blocked ? <Badge color="rose"><Lock className="h-3 w-3" /> Zablokowany</Badge> : <Badge color="emerald"><CheckCircle2 className="h-3 w-3" /> Aktywny</Badge>}
                  </div>
                  <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4 text-sm">
                    <div>
                      <dt className="text-slate-500">Login sklepu</dt>
                      <dd className="font-mono font-bold text-slate-900">{s.login}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Punkty za zakupy</dt>
                      <dd className="font-bold text-slate-900">{s.pointsPercent}%</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Papier paragonu</dt>
                      <dd className="font-bold text-slate-900">{s.paperWidth} mm</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Paragony</dt>
                      <dd className="font-bold text-slate-900">{s.receiptCounter}</dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    <Btn size="sm" variant="secondary" onClick={() => openEdit(s)}>
                      <Pencil className="h-4 w-4" /> Edytuj dane
                    </Btn>
                    <Btn size="sm" variant="secondary" onClick={() => { setPwStore(s); setNewPw(""); setPwError(""); }}>
                      <KeyRound className="h-4 w-4" /> Zmień hasło
                    </Btn>
                    <Btn size="sm" variant={s.blocked ? "soft" : "danger"} onClick={() => toggleBlocked(s)}>
                      {s.blocked ? <CheckCircle2 className="h-4 w-4" /> : <Ban className="h-4 w-4" />} {s.blocked ? "Odblokuj" : "Zablokuj"}
                    </Btn>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Dodawanie / edycja sklepu */}
      <Modal
        open={form !== null}
        onClose={() => (!saving ? setForm(null) : undefined)}
        title={form?.id ? "Edytuj sklep" : "Nowy sklep"}
        subtitle={form?.id ? "Zmień dane sklepu. Hasło zmieniasz tylko, gdy chcesz je zresetować." : `Sklep dostanie domyślne konto właściciela (PIN 0000), kategorię rabatów i ${SEED_PRODUCT_COUNT} produktów demo.`}
        size="lg"
      >
        {form ? (
          <form onSubmit={saveForm} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nazwa sklepu">
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="np. Sklep u Sawrka" />
              </Field>
              <Field label="Adres (opcjonalnie)">
                <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="ul., miasto" />
              </Field>
              <Field label="Login sklepu">
                <Input value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} autoCapitalize="none" placeholder="np. sklep1" />
              </Field>
              <Field label={form.id ? "Nowe hasło (opcjonalnie)" : "Hasło sklepu"}>
                <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={form.id ? "zostaw puste, aby nie zmieniać" : "min. 4 znaki"} />
              </Field>
              <Field label="Punkty lojalnościowe (% od zapłaty)" hint="Np. 5 oznacza, że za zakupy za 100 zł klient dostaje 5 punktów.">
                <Input inputMode="decimal" value={form.pointsPercent} onChange={(e) => setForm({ ...form, pointsPercent: e.target.value })} />
              </Field>
              <Field label="Szerokość papieru paragonu">
                <select
                  value={form.paperWidth}
                  onChange={(e) => setForm({ ...form, paperWidth: Number(e.target.value) === 80 ? 80 : 58 })}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                >
                  <option value={58}>58 mm (mała drukarka)</option>
                  <option value={80}>80 mm</option>
                </select>
              </Field>
            </div>
            {formError ? <Alert tone="error">{formError}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Btn type="button" variant="secondary" onClick={() => setForm(null)} disabled={saving}>
                Anuluj
              </Btn>
              <Btn type="submit" disabled={saving}>
                {saving ? <Spinner /> : null} {form.id ? "Zapisz zmiany" : "Utwórz sklep"}
              </Btn>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Zmiana hasła sklepu */}
      <Modal open={pwStore !== null} onClose={() => setPwStore(null)} title="Zmiana hasła sklepu" subtitle={pwStore?.name} size="sm">
        <form onSubmit={saveStorePassword} className="flex flex-col gap-4">
          <Field label="Nowe hasło sklepu">
            <Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="min. 4 znaki" />
          </Field>
          {pwError ? <Alert tone="error">{pwError}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Btn type="button" variant="secondary" onClick={() => setPwStore(null)}>
              Anuluj
            </Btn>
            <Btn type="submit">Zapisz hasło</Btn>
          </div>
        </form>
      </Modal>

      {/* Zmiana hasła administratora */}
      <Modal open={adminPwOpen} onClose={() => setAdminPwOpen(false)} title="Hasło administratora" size="sm">
        <form onSubmit={saveAdminPassword} className="flex flex-col gap-4">
          <Field label="Stare hasło">
            <Input type="password" value={oldAdminPw} onChange={(e) => setOldAdminPw(e.target.value)} />
          </Field>
          <Field label="Nowe hasło" hint="Min. 6 znaków.">
            <Input type="password" value={newAdminPw} onChange={(e) => setNewAdminPw(e.target.value)} />
          </Field>
          {adminPwError ? <Alert tone="error">{adminPwError}</Alert> : null}
          {adminPwOk ? <Alert tone="success">{adminPwOk}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Btn type="button" variant="secondary" onClick={() => setAdminPwOpen(false)}>
              Zamknij
            </Btn>
            <Btn type="submit" disabled={!oldAdminPw || !newAdminPw}>
              Zmień hasło
            </Btn>
          </div>
        </form>
      </Modal>
    </main>
  );
}

export default function AdminPage() {
  return pinMode ? <SystemAdmin /> : <LegacyAdminPage />;
}
