"use client";
import { useEffect, useState } from "react";
import { Alert, Btn, Field, Input } from "@/components/ui";
import { pinRequest } from "./request";
type Store = { id: string; name: string; blocked: boolean };
export default function SystemAdmin() {
  const [stores, setStores] = useState<Store[]>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setStores((await pinRequest<{ stores: Store[] }>("admin", { action: "stores" })).stores);
  }
  useEffect(() => {
    void refresh().catch(() => {});
  }, []);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Operacja nie powiodła się.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-2xl font-bold">Administrator KasaSklep</h1>
      {message && <Alert tone="error">{message}</Alert>}
      {stores ? (
        <>
          <Btn
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await pinRequest("admin", { action: "logout" });
                setStores(undefined);
              })
            }
          >
            Wyloguj
          </Btn>
          <ul className="space-y-3">
            {stores.map((store) => (
              <li key={store.id} className="flex items-center justify-between rounded-xl border p-4">
                <span>{store.name}</span>
                <Btn
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await pinRequest("admin", { action: "block", store: store.id, blocked: !store.blocked });
                      await refresh();
                    })
                  }
                >
                  {store.blocked ? "Odblokuj" : "Zablokuj"}
                </Btn>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const secret = new FormData(form).get("secret");
            form.reset();
            void run(async () => {
              await pinRequest("admin", { action: "login", secret });
              await refresh();
            });
          }}
        >
          <Field label="Klucz administratora systemu">
            <Input name="secret" type="password" autoComplete="off" required />
          </Field>
          <Btn disabled={busy}>Zaloguj administratora</Btn>
        </form>
      )}
    </main>
  );
}
