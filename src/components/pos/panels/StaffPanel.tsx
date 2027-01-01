"use client";

// Zarządzanie kontami kasy (tylko właściciel): dodawanie, zmiana imienia, roli, PIN-u, usuwanie.
import { KeyRound, Pencil, Plus, Trash2, UserCog } from "lucide-react";
import { useState } from "react";
import { Alert, Badge, Btn, Card, Field, Input, Modal, cx } from "@/components/ui";
import { hashSecret } from "@/lib/hash";
import { newId } from "@/lib/ids";
import { isManagerRole, makeManagerCardCode, managerCardCode, staffWithCards } from "@/lib/staff-card";
import { ROLE_DESCRIPTION, ROLE_LABEL, type Role, type Staff } from "@/lib/types";
import type { PosCtx } from "../ctx";

const ROLES: Role[] = ["owner", "manager", "seller", "viewer"];
const ROLE_BADGE: Record<Role, "amber" | "violet" | "emerald" | "blue"> = {
  owner: "amber",
  manager: "violet",
  seller: "emerald",
  viewer: "blue",
};

interface FormState {
  id?: string;
  name: string;
  role: Role;
  pin: string;
}

export function StaffPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staffList, setStaffList, staff, toast } = pos;
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const sorted = [...staffList].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name, "pl"));
  const owners = staffList.filter((s) => s.role === "owner");

  function openAdd() {
    setError("");
    setForm({ name: "", role: "seller", pin: "" });
  }

  function openEdit(s: Staff) {
    setError("");
    setForm({ id: s.id, name: s.name, role: s.role, pin: "" });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    const name = form.name.trim();
    if (name.length < 2) {
      setError("Podaj imię i nazwisko pracownika.");
      return;
    }
    if (form.id) {
      if (form.pin && !/^\d{4}$/.test(form.pin)) {
        setError("PIN musi mieć dokładnie 4 cyfry.");
        return;
      }
      const prev = staffList.find((s) => s.id === form.id);
      if (!prev) return;
      if (form.pin && backend.mode === "local" && staffList.some((s) => s.id !== prev.id && s.pinHash === hashSecret(form.pin))) {
        setError("Ten PIN jest już używany przez inną osobę. Wybierz inny.");
        return;
      }
      if (prev.role === "owner" && form.role !== "owner" && owners.length <= 1) {
        setError("W sklepie musi zostać przynajmniej jeden właściciel.");
        return;
      }
      if (backend.mode === "supabase" && form.pin) {
        if (name !== prev.name || form.role !== prev.role) {
          setError("Zapisz nowy PIN osobno, bez zmiany imienia lub roli.");
          return;
        }
        setSaving(true);
        try {
          const response = await fetch("/api/kasa-auth", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-bank-request": "1" },
            body: JSON.stringify({ action: "issue", staff: prev.id, pin: form.pin, active: true }),
          });
          const result = await response.json();
          if (!response.ok || result.ok !== true) throw new Error(result.error || "Nie udało się ustawić PIN-u.");
          toast(prev.id === staff.id ? "PIN zmieniony. Zaloguj się ponownie." : "Zapisano nowy PIN pracownika.");
          setForm(null);
          if (prev.id === staff.id) window.location.assign("/sklep");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Nie udało się ustawić PIN-u.");
        } finally {
          setSaving(false);
        }
        return;
      }
      let cardCode = prev.cardCode ?? null;
      if (isManagerRole(form.role)) cardCode = prev.cardCode || managerCardCode(prev);
      const next: Staff = { ...prev, name, role: form.role, pinHash: form.pin ? hashSecret(form.pin) : prev.pinHash, cardCode };
      setSaving(true);
      try {
        await backend.saveStaff(next);
        setStaffList((l) => l.map((s) => (s.id === next.id ? next : s)));
        toast("Zapisano zmiany pracownika.");
        setForm(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Nie udało się zapisać.");
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!/^\d{4}$/.test(form.pin)) {
      setError("PIN musi mieć dokładnie 4 cyfry (np. 4321).");
      return;
    }
    if (staffList.some((s) => s.pinHash === hashSecret(form.pin))) {
      setError("Ten PIN jest już używany przez inną osobę. Wybierz inny.");
      return;
    }
    const cardCode = isManagerRole(form.role)
      ? makeManagerCardCode(staffWithCards(staffList).map((x) => x.code))
      : null;
    const created: Staff = {
      id: newId("stf"),
      storeId: store.id,
      name,
      role: form.role,
      pinHash: hashSecret(form.pin),
      createdAt: new Date().toISOString(),
      cardCode,
    };
    setSaving(true);
    try {
      await backend.saveStaff(created);
      setStaffList((l) => [...l, created]);
      toast(`Dodano pracownika: ${created.name}.`);
      setForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(s: Staff) {
    if (s.id === staff.id) {
      alert("Nie możesz usunąć konta, na którym teraz pracujesz.");
      return;
    }
    if (s.role === "owner" && owners.length <= 1) {
      alert("W sklepie musi zostać przynajmniej jeden właściciel.");
      return;
    }
    if (!confirm(`Usunąć konto pracownika „${s.name}”? Tej operacji nie można cofnąć.`)) return;
    try {
      await backend.deleteStaff(s.id);
      setStaffList((l) => l.filter((x) => x.id !== s.id));
      toast(`Usunięto pracownika: ${s.name}.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Nie udało się usunąć.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <UserCog className="h-6 w-6 text-emerald-600" /> Pracownicy kasy
          </h1>
          <p className="text-sm text-slate-500">Każda osoba ma własny 4-cyfrowy PIN i rolę, która określa uprawnienia.</p>
        </div>
        <Btn onClick={openAdd}>
          <Plus className="h-5 w-5" /> Dodaj pracownika
        </Btn>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {sorted.map((s) => (
          <Card key={s.id} className="flex items-start justify-between gap-3 p-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-base font-extrabold", s.role === "owner" ? "bg-amber-100 text-amber-800" : s.role === "manager" ? "bg-violet-100 text-violet-800" : s.role === "seller" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800")}>
                {s.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("")}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{s.name}</span>
                  {s.id === staff.id ? <Badge color="emerald">to Ty</Badge> : null}
                </div>
                <Badge color={ROLE_BADGE[s.role]} className="mt-1">{ROLE_LABEL[s.role]}</Badge>
                <p className="mt-1.5 text-xs leading-snug text-slate-500">{ROLE_DESCRIPTION[s.role]}</p>
                {isManagerRole(s.role) ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Kod karty uprawnień: <b className="font-mono text-slate-700">{managerCardCode(s)}</b> (wydruk w zakładce Karty)
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-1.5">
              <Btn size="sm" variant="secondary" onClick={() => openEdit(s)}>
                <Pencil className="h-4 w-4" /> Edytuj
              </Btn>
              <Btn size="sm" variant="ghost" onClick={() => remove(s)} className="text-rose-600 hover:bg-rose-50">
                <Trash2 className="h-4 w-4" /> Usuń
              </Btn>
            </div>
          </Card>
        ))}
      </div>

      <Card className="p-5 text-sm text-slate-600">
        <h2 className="mb-2 font-bold text-slate-900">Role w sklepie</h2>
        <ul className="space-y-1.5">
          {ROLES.map((r) => (
            <li key={r}>
              <b className="text-slate-800">{ROLE_LABEL[r]}:</b> {ROLE_DESCRIPTION[r]}
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={form !== null} onClose={() => (!saving ? setForm(null) : undefined)} title={form?.id ? "Edytuj pracownika" : "Nowy pracownik"} size="md">
        {form ? (
          <form onSubmit={save} className="flex flex-col gap-4">
            <Field label="Imię i nazwisko">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="np. Ola Nowak" />
            </Field>
            <Field label="Rola" hint={ROLE_DESCRIPTION[form.role]}>
              <div className="grid gap-2 sm:grid-cols-2">
                {ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setForm({ ...form, role: r })}
                    className={cx(
                      "h-12 cursor-pointer rounded-xl border-2 px-3 text-left text-sm font-bold transition",
                      form.role === r ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                    )}
                  >
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={form.id ? "Nowy PIN (zostaw puste, aby nie zmieniać)" : "PIN (4 cyfry)"} hint="PIN służy do logowania na kasie i w skanerze.">
              <Input
                inputMode="numeric"
                value={form.pin}
                onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                placeholder="••••"
                className="max-w-[160px] text-center font-mono text-xl tracking-[0.4em]"
              />
            </Field>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Btn type="button" variant="secondary" onClick={() => setForm(null)} disabled={saving}>
                Anuluj
              </Btn>
              <Btn type="submit" disabled={saving}>
                <KeyRound className="h-4 w-4" /> {form.id ? "Zapisz zmiany" : "Dodaj pracownika"}
              </Btn>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
