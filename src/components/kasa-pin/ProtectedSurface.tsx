"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Btn } from "@/components/ui";
import Access from "./Access";
import SecureSale from "./SecureSale";
import SecureScanner from "./SecureScanner";
import Payroll from "./Payroll";
import CatalogPanel from "./CatalogPanel";
import LoyaltyPanel from "./LoyaltyPanel";
import PromotionsAdminPanel from "./PromotionsAdminPanel";
import Overtime from "./Overtime";
import { pinRequest } from "./request";

type Profile = { person: { role: string }; store: { id:string;name: string;address:string;paper_width:number } };
type Work = { role: string; open: boolean; maySell: boolean; reason?: string };
const buttons = {
  open: "Otwórz zmianę",
  close: "Zamknij zmianę",
  start: "Rozpocznij pracę",
  pause: "Przerwa",
  resume: "Wracam",
  end: "Zakończ pracę",
} as const;

export default function ProtectedSurface({ scanner = false }: { scanner?: boolean }) {
  const [profile, setProfile] = useState<Profile | null>();
  const [work, setWork] = useState<Work>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void pinRequest<Profile>("auth", { action: "profile" })
      .then(async (current) => {
        if (!active) return;
        setProfile(current);
        if (!scanner && current.person.role !== "viewer") {
          await pinRequest<Work>("work", { action: "status" })
            .then((value) => {
              if (active) setWork(value);
            })
            .catch((e) => {
              if (active) setError(e.message);
            });
        }
      })
      .catch(() => {
        if (active) setProfile(null);
      });
    return () => {
      active = false;
    };
  }, [scanner]);
  if (profile === undefined) return <main className="p-6">Sprawdzam sesję kasy…</main>;
  if (!profile) return <Access destination={scanner ? "/skaner" : "/kasa"} />;
  return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-2xl font-bold">
        {scanner ? "Skaner" : "Kasa"} · {profile.store.name}
      </h1>
      <Link className="text-emerald-800 underline" href="/sklep">
        Konto i ustawienia
      </Link>
      {!scanner && work && (
        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-bold">Zmiana i praca</h2>
          <p>{work.open ? "Zmiana otwarta" : "Brak otwartej zmiany"}</p>
          {work.reason && <p>{work.reason}</p>}
          <div className="flex flex-wrap gap-2">
            {Object.entries(buttons)
              .filter(([action]) =>
                (action === "open" || action === "close")
                  ? (action === "close" ? work.open : !work.open) && (work.role === "owner" || work.role === "manager")
                  : work.open && (work.role === "manager" || work.role === "seller"),
              )
              .map(([action, label]) => (
                <Btn
                  key={action}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      await pinRequest("work", { action });
                    } catch (e) {
                      setError(e instanceof Error ? e.message : "Nie udało się zapisać.");
                    } finally {
                      await pinRequest<Work>("work", { action: "status" })
                        .then(setWork)
                        .catch(() => {});
                      setBusy(false);
                    }
                  }}
                >
                  {label}
                </Btn>
              ))}
          </div>
        </section>
      )}
      {!scanner && profile.person.role!=="viewer" && <SecureSale shop={profile.store} maySell={Boolean(work?.maySell)} />}
      {!scanner && (profile.person.role==="owner"||profile.person.role==="manager") && <Payroll />}
      {!scanner && (profile.person.role==="owner"||profile.person.role==="manager") && <CatalogPanel shop={profile.store} role={profile.person.role} />}
      {!scanner && (profile.person.role==="owner"||(profile.person.role==="manager"&&work?.maySell)) &&
        <LoyaltyPanel store={profile.store} role={profile.person.role}/>}
      {!scanner && (profile.person.role==="owner"||(profile.person.role==="manager"&&work?.maySell)) &&
        <PromotionsAdminPanel shop={profile.store} role={profile.person.role}/>}
      {!scanner && profile.person.role!=="viewer" && <Overtime />}
      {scanner && profile.person.role !== "viewer" && <SecureScanner />}
      {error && <Alert tone="error">{error}</Alert>}
      {scanner&&<Alert tone="info">Sesja PIN działa. Skaner wymaga aktywnego parowania z kasą.</Alert>}
    </main>
  );
}
