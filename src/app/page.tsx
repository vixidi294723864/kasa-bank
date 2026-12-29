"use client";

// Strona startowa: wybór wejścia (kasa sklepu, panel administratora, skaner na telefon).
import Link from "next/link";
import { ArrowRight, Database, HardDrive, ScanBarcode, ShieldCheck, Store } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { isSupabaseConfigured } from "@/lib/backend";

export default function HomePage() {
  const [supabase, setSupabase] = useState<boolean | null>(null);
  useEffect(() => {
    setSupabase(isSupabaseConfigured());
  }, []);

  const tiles = [
    {
      href: "/sklep",
      title: "Kasa sklepu",
      text: "Logowanie sklepu, PIN pracownika i sprzedaż na kasie.",
      icon: Store,
      className: "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-emerald-600/30",
    },
    {
      href: "/admin",
      title: "Panel administratora",
      text: "Zakładanie sklepów, loginy, hasła i blokowanie kont.",
      icon: ShieldCheck,
      className: "bg-white text-slate-900 border border-slate-200 shadow-slate-300/30",
    },
    {
      href: "/skaner",
      title: "Skaner na telefon",
      text: "Telefon jako skaner kodów kreskowych dla otwartej kasy.",
      icon: ScanBarcode,
      className: "bg-white text-slate-900 border border-slate-200 shadow-slate-300/30",
    },
  ];

  return (
    <main className="relative min-h-dvh overflow-hidden bg-gradient-to-b from-emerald-50 via-slate-50 to-white">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-40 h-80 w-80 rounded-full bg-teal-200/40 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-amber-100/60 blur-3xl" />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center px-6 py-12">
        <div className="mb-10 flex flex-col items-start gap-5">
          <Logo size="lg" />
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Kasa fiskalna do nauki i zabawy
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-slate-600">
              Symulator kasy sklepowej dla Sawrka: kafelki produktów, paragony jak z drukarki termicznej, rabaty,
              punkty lojalnościowe, zwroty i raporty. Działa na iPadzie, telefonie i komputerze.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {tiles.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`group flex flex-col justify-between gap-6 rounded-3xl p-6 shadow-xl transition hover:-translate-y-0.5 hover:shadow-2xl active:translate-y-0 ${t.className}`}
            >
              <div className="flex items-start justify-between">
                <div
                  className={`grid h-14 w-14 place-items-center rounded-2xl ${
                    t.href === "/sklep" ? "bg-white/20" : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  <t.icon className="h-7 w-7" />
                </div>
                <ArrowRight className="h-6 w-6 opacity-50 transition group-hover:translate-x-1 group-hover:opacity-100" />
              </div>
              <div>
                <div className="text-xl font-bold">{t.title}</div>
                <div className={`mt-1 text-sm ${t.href === "/sklep" ? "text-emerald-50" : "text-slate-500"}`}>{t.text}</div>
              </div>
            </Link>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-500">
          {supabase === null ? null : supabase ? (
            <span className="inline-flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-600" /> Tryb bazy: Supabase
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-emerald-600" /> Tryb lokalny: dane zapisują się w tej przeglądarce
            </span>
          )}
          <span>Konto demo sklepu: <b className="text-slate-700">demo</b> / <b className="text-slate-700">sklep123</b></span>
          <span>PIN właściciela: <b className="text-slate-700">0000</b></span>
        </div>
      </div>
    </main>
  );
}
