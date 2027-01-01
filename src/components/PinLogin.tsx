"use client";

// Ekran logowania PIN-em: wybór pracownika z listy + klawiatura numeryczna jak przy odblokowywaniu telefonu.
import { Delete, LogIn, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { hashSecret } from "@/lib/hash";
import { ROLE_DESCRIPTION, ROLE_LABEL, type Role, type Staff, type Store } from "@/lib/types";
import { cx } from "./ui";

const ROLE_COLOR: Record<Role, string> = {
  owner: "bg-amber-100 text-amber-800",
  manager: "bg-violet-100 text-violet-800",
  seller: "bg-emerald-100 text-emerald-800",
  viewer: "bg-blue-100 text-blue-800",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const AVATAR_COLORS = [
  "from-emerald-400 to-teal-500",
  "from-violet-400 to-purple-500",
  "from-amber-400 to-orange-500",
  "from-sky-400 to-blue-500",
  "from-rose-400 to-pink-500",
];

export function PinLogin({
  store,
  staff,
  onSuccess,
  hint,
}: {
  store: Store;
  staff: Staff[];
  onSuccess: (staff: Staff) => void;
  hint?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(staff.length === 1 ? staff[0].id : null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);

  const selected = staff.find((s) => s.id === selectedId) ?? null;

  const submit = useCallback(
    async (value: string) => {
      if (!selected) return;
      try {
        const res = await fetch("/api/kasa-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-bank-request": "1" },
          body: JSON.stringify({ action: "login", staff: selected.id, store: store.id, pin: value }),
        });
        if (res.ok) {
          setError("");
          onSuccess(selected);
        } else {
          setError("Nieprawidłowy PIN. Spróbuj jeszcze raz.");
          setShake(true);
          setTimeout(() => setShake(false), 450);
          setPin("");
        }
      } catch {
        setError("Nie udało się zalogować. Spróbuj ponownie.");
        setShake(true);
        setTimeout(() => setShake(false), 450);
        setPin("");
      }
    },
    [selected, store.id, onSuccess],
  );

  const press = useCallback(
    (key: string) => {
      if (!selected) {
        setError("Najpierw wybierz osobę z listy.");
        return;
      }
      setError("");
      if (key === "del") {
        setPin((p) => p.slice(0, -1));
        return;
      }
      if (key === "C") {
        setPin("");
        return;
      }
      if (pin.length >= 4) return;
      const next = pin + key;
      setPin(next);
      if (next.length === 4) setTimeout(() => submit(next), 120);
    },
    [pin, selected, submit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Escape") press("C");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "del"];

  return (
    <div className="grid flex-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
      {/* Lista pracowników */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          <ShieldCheck className="h-4 w-4" /> Wybierz swoją kartę
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {staff.map((s, i) => {
            const active = s.id === selectedId;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setSelectedId(s.id);
                  setPin("");
                  setError("");
                }}
                className={cx(
                  "flex cursor-pointer items-center gap-3 rounded-2xl border-2 bg-white p-3 text-left transition",
                  active
                    ? "border-emerald-500 shadow-lg shadow-emerald-500/15"
                    : "border-transparent shadow-sm hover:border-slate-200 hover:bg-slate-50",
                )}
              >
                <div
                  className={cx(
                    "grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br text-base font-bold text-white",
                    AVATAR_COLORS[i % AVATAR_COLORS.length],
                  )}
                >
                  {initials(s.name)}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-bold text-slate-900">{s.name}</div>
                  <span className={cx("mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", ROLE_COLOR[s.role])}>
                    {ROLE_LABEL[s.role]}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
        {selected ? (
          <div className="rounded-2xl bg-white/70 p-4 text-sm text-slate-600">
            <b className="text-slate-800">{ROLE_LABEL[selected.role]}:</b> {ROLE_DESCRIPTION[selected.role]}
          </div>
        ) : null}
        {hint ? <div className="text-sm text-slate-500">{hint}</div> : null}
      </div>

      {/* Klawiatura PIN */}
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="text-center">
          <div className="text-sm font-medium text-slate-500">Wpisz PIN do kasy</div>
          <div className="text-lg font-bold text-slate-900">{selected ? selected.name : "— wybierz osobę —"}</div>
        </div>

        <div className={cx("flex gap-3", shake && "anim-pulse")} style={shake ? { transform: "translateX(0)" } : undefined}>
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={cx(
                "grid h-14 w-12 place-items-center rounded-2xl border-2 text-2xl font-bold transition sm:h-16 sm:w-14",
                error
                  ? "border-rose-300 bg-rose-50 text-rose-500"
                  : i < pin.length
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-slate-50 text-slate-300",
              )}
            >
              {i < pin.length ? "•" : ""}
            </div>
          ))}
        </div>

        <div className="h-5 text-sm font-medium text-rose-600">{error}</div>

        <div className="grid w-full max-w-[320px] grid-cols-3 gap-2.5">
          {keys.map((k) => (
            <button
              key={k}
              onClick={() => press(k)}
              className={cx(
                "grid h-16 cursor-pointer place-items-center rounded-2xl text-2xl font-bold transition active:scale-95",
                k === "C"
                  ? "bg-rose-50 text-rose-600 hover:bg-rose-100"
                  : k === "del"
                    ? "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    : "bg-slate-100 text-slate-900 hover:bg-emerald-50 hover:text-emerald-700 active:bg-emerald-100",
              )}
            >
              {k === "del" ? <Delete className="h-6 w-6" /> : k}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <LogIn className="h-3.5 w-3.5" /> Sklep: {store.name}
        </div>
      </div>
    </div>
  );
}
