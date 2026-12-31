"use client";

import { useEffect, useState } from "react";
import { Alert, Btn, Field, Input } from "@/components/ui";

import Link from "next/link";
import { pinRequest } from "./request";

type Person = { staff_id: string; store_id: string; role: string };
type Staff = { id: string; name: string; role: string };
type Store = { id: string; name: string; address: string; points_percent: number; paper_width: number };
type Profile = { person: Person; staff?: Staff[]; store: Store };
const action = (body: object) => pinRequest<Profile>("auth", body);

export default function KasaAccess({ destination }: { destination?: "/kasa" | "/skaner" } = {}) {
  const [person, setPerson] = useState<Person | undefined>();
  const [store, setStore] = useState<Store | undefined>();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function refresh() {
    const result = await action({ action: "profile" });
    setPerson(result.person);
    setStaff(result.staff ?? []);
    setStore(result.store);
  }
  useEffect(() => {
    void refresh().catch(() => {});
  }, []);
  async function submit(
    form: HTMLFormElement,
    kind: "login" | "issue" | "bootstrap" | "manage_staff" | "store_settings",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const fields = new FormData(form);
    try {
      await action({
        action: kind,
        ...Object.fromEntries(fields),
        active: fields.get("state") !== "inactive",
        ...(kind === "manage_staff" ? { create: !fields.get("staff") } : {}),
        ...(kind === "store_settings"
          ? { points: Number(fields.get("points")), paper: Number(fields.get("paper")) }
          : {}),
      });
      form.reset();
      if (kind === "login" || kind === "manage_staff" || kind === "store_settings") {
        await refresh();
        if (kind === "login" && destination) window.location.assign(destination);
        if (kind !== "login") setMessage("Zapisano.");
      } else
        setMessage(
          kind === "bootstrap"
            ? "Właściciel może teraz zalogować się nowym PIN-em."
            : "Zapisano. Dotychczasowe sesje pracownika wygasły.",
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operacja nie powiodła się.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-10">
      <h1 className="text-2xl font-bold text-emerald-950">Dostęp do kasy</h1>
      {message && <Alert tone="info">{message}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {person ? (
        <>
          <p>
            Aktywna sesja pracownika {person.staff_id} w sklepie {store?.name ?? person.store_id}.
          </p>
          <div className="flex gap-3">
            <Link href="/kasa" className="text-emerald-800 underline">
              Przejdź do kasy
            </Link>
            {person.role !== "viewer" && (
              <Link href="/skaner" className="text-emerald-800 underline">
                Przejdź do skanera
              </Link>
            )}
          </div>
          <Btn
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await action({ action: "logout" });
                setPerson(undefined);
                setStaff([]);
              } catch {
                setError("Nie udało się zakończyć sesji.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Wyloguj
          </Btn>
          {person.role === "owner" && store && (
            <>
              <form
                key={store.name + store.address}
                className="space-y-3 rounded-xl border p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(e.currentTarget, "store_settings");
                }}
              >
                <h2 className="font-bold">Dane sklepu</h2>
                <Field label="Nazwa">
                  <Input name="name" defaultValue={store.name} maxLength={100} required />
                </Field>
                <Field label="Adres">
                  <Input name="address" defaultValue={store.address} maxLength={250} />
                </Field>
                <Field label="Punkty (%)">
                  <Input
                    name="points"
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    defaultValue={store.points_percent}
                    required
                  />
                </Field>
                <Field label="Papier">
                  <select name="paper" defaultValue={store.paper_width}>
                    <option value="58">58 mm</option>
                    <option value="80">80 mm</option>
                  </select>
                </Field>
                <Btn disabled={busy}>Zapisz sklep</Btn>
              </form>
              <form
                className="space-y-3 rounded-xl border p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(e.currentTarget, "manage_staff");
                }}
              >
                <h2 className="font-bold">Dodaj lub zmień pracownika</h2>
                <Field label="Pracownik">
                  <select name="staff">
                    <option value="">Nowy pracownik</option>
                    {staff
                      .filter((s) => s.role !== "owner")
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Imię i nazwisko">
                  <Input name="name" required minLength={2} maxLength={100} />
                </Field>
                <Field label="Rola">
                  <select name="role" defaultValue="seller">
                    <option value="manager">Menedżer</option>
                    <option value="seller">Sprzedawca</option>
                    <option value="viewer">Podgląd</option>
                  </select>
                </Field>
                <Field label="Nowy PIN">
                  <Input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required />
                </Field>
                <Field label="Dostęp">
                  <select name="state">
                    <option value="active">Aktywny</option>
                    <option value="inactive">Zablokowany</option>
                  </select>
                </Field>
                <Btn disabled={busy}>Zapisz pracownika</Btn>
              </form>
            </>
          )}
          {person.role === "owner" && (
            <form
              className="space-y-3 rounded-xl border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(e.currentTarget, "issue");
              }}
            >
              <h2 className="font-bold">Wydaj PIN pracownikowi</h2>
              <Field label="Pracownik">
                <select className="h-11 w-full rounded-xl border px-3" name="staff" required>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.role}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="PIN">
                <Input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required />
              </Field>
              <Field label="Dostęp">
                <select className="h-11 w-full rounded-xl border px-3" name="state">
                  <option value="active">Aktywny</option>
                  <option value="inactive">Zablokowany</option>
                </select>
              </Field>
              <Btn type="submit" disabled={busy}>
                Zapisz dostęp
              </Btn>
            </form>
          )}
        </>
      ) : (
        <>
          <form
            className="space-y-3 rounded-xl border p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(e.currentTarget, "login");
            }}
          >
            <Field label="Identyfikator sklepu">
              <Input name="store" required maxLength={100} />
            </Field>
            <Field label="Identyfikator pracownika">
              <Input name="staff" required maxLength={100} />
            </Field>
            <Field label="PIN pracownika">
              <Input
                name="pin"
                type="password"
                autoComplete="current-password"
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                required
              />
            </Field>
            <Btn type="submit" disabled={busy}>
              Zaloguj
            </Btn>
          </form>
          <details>
            <summary className="cursor-pointer font-semibold">Pierwsze uruchomienie przez właściciela</summary>
            <form
              className="space-y-3 rounded-xl border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(e.currentTarget, "bootstrap");
              }}
            >
              <Field label="Sekret startowy">
                <Input name="secret" type="password" autoComplete="off" required />
              </Field>
              <Field label="Nowy PIN właściciela">
                <Input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required />
              </Field>
              <Btn type="submit" disabled={busy}>
                Ustaw PIN właściciela
              </Btn>
            </form>
          </details>
        </>
      )}
    </main>
  );
}
