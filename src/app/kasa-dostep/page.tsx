"use client";

import { useEffect, useState } from "react";
import { Alert, Btn, Field, Input } from "@/components/ui";

type Person = { staff_id: string; store_id: string; role: string };
type Staff = { id: string; name: string; role: string };
async function action(input: object) {
  const res = await fetch("/api/kasa-auth", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-bank-request": "1" },
    body: JSON.stringify(input),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Nie udało się wykonać operacji.");
  return result;
}

export default function KasaAccess() {
  const [person, setPerson] = useState<Person | undefined>();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function refresh() {
    const result = await action({ action: "profile" });
    setPerson(result.person);
    setStaff(result.staff ?? []);
  }
  useEffect(() => {
    void refresh().catch(() => {});
  }, []);
  async function submit(form: HTMLFormElement, kind: "login" | "issue" | "bootstrap") {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const fields = new FormData(form);
    try {
      await action({ action: kind, ...Object.fromEntries(fields), active: fields.get("state") !== "inactive" });
      form.reset();
      if (kind === "login") await refresh();
      else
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
            Aktywna sesja pracownika {person.staff_id} w sklepie {person.store_id}.
          </p>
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
