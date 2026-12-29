"use client";

// Ustawienia sklepu: zasady programu lojalnościowego, szerokość papieru, dane sklepu.
import { Save, Settings } from "lucide-react";
import { useState } from "react";
import { Alert, Btn, Card, Field, Input } from "@/components/ui";
import type { PosCtx } from "../ctx";

export function SettingsPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, setStore, toast } = pos;
  const [percent, setPercent] = useState(String(store.pointsPercent));
  const [paper, setPaper] = useState<58 | 80>(store.paperWidth);
  const [name, setName] = useState(store.name);
  const [address, setAddress] = useState(store.address);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const pct = Number(percent.replace(",", "."));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setError("Procent punktów musi być liczbą od 0 do 100.");
      return;
    }
    if (!name.trim()) {
      setError("Nazwa sklepu nie może być pusta.");
      return;
    }
    setSaving(true);
    try {
      const next = { ...store, name: name.trim(), address: address.trim(), pointsPercent: pct, paperWidth: paper };
      await backend.updateStore(next);
      setStore(next);
      toast("Zapisano ustawienia sklepu.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Settings className="h-6 w-6 text-emerald-600" /> Ustawienia sklepu
        </h1>
        <p className="text-sm text-slate-500">Zasady programu lojalnościowego, wydruk paragonu i dane sklepu.</p>
      </div>

      <Card className="grid gap-5 p-6 md:grid-cols-2">
        <div className="md:col-span-2">
          <h2 className="text-lg font-bold text-slate-900">Program lojalnościowy</h2>
          <p className="text-sm text-slate-500">Klient dostaje punkty za każdą zapłatę. 1 punkt = 1 zł rabatu przy kolejnych zakupach.</p>
        </div>
        <Field label="Procent kwoty zapłaconej jako punkty" hint="Np. 5 oznacza, że za zakupy za 100 zł klient dostaje 5 punktów (5 zł rabatu).">
          <div className="flex items-center gap-2">
            <Input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value.replace(/[^\d.,]/g, ""))} className="max-w-[140px] text-center text-lg font-bold" />
            <span className="text-lg font-bold text-slate-500">%</span>
          </div>
        </Field>
        <Field label="Szerokość papieru paragonu" hint="Wybierz 58 mm dla małej drukarki termicznej albo 80 mm dla szerszej.">
          <div className="flex gap-2">
            {([58, 80] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaper(w)}
                className={`h-12 flex-1 cursor-pointer rounded-xl text-base font-bold transition ${
                  paper === w ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {w} mm{w === 58 ? " (mała drukarka)" : ""}
              </button>
            ))}
          </div>
        </Field>

        <div className="md:col-span-2">
          <h2 className="text-lg font-bold text-slate-900">Dane sklepu na paragonie</h2>
        </div>
        <Field label="Nazwa sklepu">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Adres">
          <Input value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>

        {error ? <div className="md:col-span-2"><Alert tone="error">{error}</Alert></div> : null}
        <div className="md:col-span-2">
          <Btn type="submit" size="lg" disabled={saving}>
            <Save className="h-5 w-5" /> Zapisz ustawienia
          </Btn>
        </div>
      </Card>

      <Card className="p-6 text-sm text-slate-600">
        <h2 className="mb-2 text-lg font-bold text-slate-900">Informacje techniczne</h2>
        <ul className="list-inside list-disc space-y-1">
          <li>Tryb danych: <b>{backend.mode === "supabase" ? "Supabase (chmura)" : "lokalny (IndexedDB w tej przeglądarce)"}</b></li>
          <li>Login sklepu: <b className="font-mono">{store.login}</b> — hasło zmienia administrator w panelu administratora.</li>
          <li>PIN-y pracowników zmieniasz w zakładce <b>Pracownicy</b>.</li>
        </ul>
      </Card>
    </form>
  );
}
