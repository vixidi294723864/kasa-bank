"use client";

// Karty do wydruku (Word .docx): lojalnościowe klientów oraz karty menedżerów i właścicieli (podnoszenie uprawnień).
import { CreditCard, Download, FileText, Search, ShieldCheck, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Input, Spinner } from "@/components/ui";
import { code128Bars } from "@/lib/barcode";
import { downloadBlob, generateCardsDocx, generateStaffCardsDocx, safeFileName } from "@/lib/cards";
import { fmtPoints } from "@/lib/money";
import { managerCardCode } from "@/lib/staff-card";
import { ROLE_LABEL, type Customer, type Staff } from "@/lib/types";
import type { PosCtx } from "../ctx";

/** Podgląd kodu kreskowego Code 128 (SVG). */
function BarcodeSvg({ value, height = 56 }: { value: string; height?: number }) {
  const { bars, modules } = useMemo(() => code128Bars(value), [value]);
  return (
    <svg viewBox={`0 0 ${modules} 10`} preserveAspectRatio="none" style={{ height }} className="w-full max-w-[260px] text-slate-900" role="img" aria-label={`Kod kreskowy ${value}`}>
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={10} fill="currentColor" />
      ))}
    </svg>
  );
}

export function CardsPanel({ pos }: { pos: PosCtx }) {
  const { store, customers, staffList, toast } = pos;
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...customers]
      .filter((c) => !q || c.number.includes(q) || `${c.firstName} ${c.lastName}`.toLowerCase().includes(q))
      .sort((a, b) => a.lastName.localeCompare(b.lastName, "pl"));
  }, [customers, query]);

  // Karty menedżerów i właścicieli (osobne od kart klientów).
  const staffCards = useMemo(
    () =>
      [...staffList]
        .filter((s) => s.role === "owner" || s.role === "manager")
        .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, "pl") : a.role === "owner" ? -1 : 1))
        .map((s) => ({ staff: s, code: managerCardCode(s) })),
    [staffList],
  );

  const preview: Customer | null = list[0] ?? null;

  // Podgląd karty rysowany na canvasie (ten sam rysunek trafia do pliku Word).
  useEffect(() => {
    if (!preview || !canvasRef.current) return;
    let cancelled = false;
    import("@/lib/cards").then(({ drawCard }) => {
      if (!cancelled && canvasRef.current) drawCard(canvasRef.current, preview, store.name);
    });
    return () => {
      cancelled = true;
    };
  }, [preview, store.name]);

  async function generateAll() {
    if (customers.length === 0) return;
    setBusy("all");
    setError("");
    try {
      const sorted = [...customers].sort((a, b) => a.lastName.localeCompare(b.lastName, "pl"));
      const blob = await generateCardsDocx(sorted, store.name, false);
      downloadBlob(blob, `karty-lojalnosciowe-${safeFileName(store.name)}.docx`);
      toast(`Wygenerowano arkusz z ${sorted.length} kartami.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wygenerować pliku Word.");
    } finally {
      setBusy(null);
    }
  }

  async function generateOne(c: Customer) {
    setBusy(c.id);
    setError("");
    try {
      const blob = await generateCardsDocx([c], store.name, true);
      downloadBlob(blob, `karta-${safeFileName(c.lastName)}-${c.number}.docx`);
      toast(`Wygenerowano kartę dla: ${c.firstName} ${c.lastName}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wygenerować pliku Word.");
    } finally {
      setBusy(null);
    }
  }

  async function generateAllStaff() {
    if (staffCards.length === 0) return;
    setBusy("staff-all");
    setError("");
    try {
      const blob = await generateStaffCardsDocx(staffCards.map((x) => x.staff), store.name, false);
      downloadBlob(blob, `karty-menedzerow-${safeFileName(store.name)}.docx`);
      toast(`Wygenerowano arkusz z ${staffCards.length} kartami menedżerów.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wygenerować pliku Word.");
    } finally {
      setBusy(null);
    }
  }

  async function generateOneStaff(s: Staff) {
    setBusy(`staff-${s.id}`);
    setError("");
    try {
      const blob = await generateStaffCardsDocx([s], store.name, true);
      downloadBlob(blob, `karta-menedzera-${safeFileName(s.name)}-${managerCardCode(s)}.docx`);
      toast(`Wygenerowano kartę menedżera dla: ${s.name}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wygenerować pliku Word.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <CreditCard className="h-6 w-6 text-emerald-600" /> Karty lojalnościowe do wydruku
          </h1>
          <p className="text-sm text-slate-500">
            Pliki Word (.docx) z zaokrąglonymi kartami: kod kreskowy, numer, imię i nazwisko. Arkusz ma 2 kolumny kart na stronę A4 z odstępami do wycięcia.
          </p>
        </div>
        <Btn size="lg" onClick={generateAll} disabled={busy !== null || customers.length === 0}>
          {busy === "all" ? <Spinner /> : <FileText className="h-5 w-5" />} Arkusz wszystkich klientów ({customers.length})
        </Btn>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj klienta: nazwisko lub numer" className="pl-10" />
          </div>
          {list.length === 0 ? (
            <Card>
              <EmptyState icon={<Users className="h-10 w-10" />} title="Brak klientów" text="Klientów dodaje właściciel w zakładce Klienci." />
            </Card>
          ) : (
            <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/70">
              <ul className="divide-y divide-slate-100">
                {list.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-extrabold text-emerald-700">
                      {(c.firstName[0] ?? "") + (c.lastName[0] ?? "")}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-slate-900">
                        {c.firstName} {c.lastName}
                      </div>
                      <div className="font-mono text-xs text-slate-500">{c.number}</div>
                    </div>
                    <Badge color="emerald">{fmtPoints(c.points)}</Badge>
                    <Btn size="sm" variant="secondary" onClick={() => generateOne(c)} disabled={busy !== null}>
                      {busy === c.id ? <Spinner className="h-4 w-4" /> : <Download className="h-4 w-4" />} Pojedyncza karta
                    </Btn>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Card className="p-5">
            <h2 className="text-lg font-extrabold text-slate-900">Podgląd karty</h2>
            {preview ? (
              <>
                <p className="mb-3 text-sm text-slate-500">
                  Podgląd dla: <b className="text-slate-700">{preview.firstName} {preview.lastName}</b> (pierwszy klient na liście wyszukiwania).
                </p>
                <canvas ref={canvasRef} className="w-full rounded-2xl shadow-md ring-1 ring-slate-200" style={{ aspectRatio: "85 / 54" }} />
                <div className="mt-4 rounded-2xl bg-slate-50 p-4">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Kod kreskowy numeru (Code 128)</div>
                  <BarcodeSvg value={preview.number} />
                  <div className="mt-1 text-center font-mono text-sm font-bold text-slate-800">{preview.number}</div>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">Dodaj klienta, aby zobaczyć podgląd karty.</p>
            )}
          </Card>
          <Card className="p-5 text-sm text-slate-600">
            <h2 className="mb-2 text-base font-bold text-slate-900">Jak wydrukować karty</h2>
            <ol className="list-inside list-decimal space-y-1">
              <li>Kliknij „Arkusz wszystkich klientów” albo „Pojedyncza karta”.</li>
              <li>Otwórz pobrany plik .docx w Wordzie lub LibreOffice Writer.</li>
              <li>Wydrukuj na papierze A4 (bez skalowania) i wytnij karty po odstępach.</li>
              <li>Karty menedżerów i właścicieli drukuje się tak samo – przyciskami w sekcji poniżej.</li>
            </ol>
          </Card>
        </div>
      </div>

      {/* Karty menedżerów i właścicieli – podnoszenie uprawnień na jeden paragon */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-violet-600" /> Karty menedżerów i właścicieli
            </h2>
            <p className="text-sm text-slate-500">
              Osobne karty z kodem kreskowym (9 cyfr, zaczyna się od 8). Kasjer skanuje taką kartę przy kasie (albo wpisuje kod ręcznie), aby na jeden paragon zrobić zwrot po zapłacie, zmienić punkty klienta albo dać rabat niestandardowy.
            </p>
          </div>
          <Btn onClick={generateAllStaff} disabled={busy !== null || staffCards.length === 0}>
            {busy === "staff-all" ? <Spinner /> : <FileText className="h-5 w-5" />} Arkusz kart menedżerów ({staffCards.length})
          </Btn>
        </div>
        {staffCards.length === 0 ? (
          <Card>
            <EmptyState icon={<ShieldCheck className="h-10 w-10" />} title="Brak menedżerów" text="Właściciel dodaje pracowników w zakładce Pracownicy." />
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {staffCards.map(({ staff: s, code }) => (
              <Card key={s.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-900">{s.name}</div>
                    <Badge color={s.role === "owner" ? "amber" : "violet"} className="mt-1">
                      {ROLE_LABEL[s.role]}
                    </Badge>
                  </div>
                  <Btn size="sm" variant="secondary" onClick={() => void generateOneStaff(s)} disabled={busy !== null}>
                    {busy === `staff-${s.id}` ? <Spinner className="h-4 w-4" /> : <Download className="h-4 w-4" />} Pobierz kartę
                  </Btn>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3">
                  <BarcodeSvg value={code} height={44} />
                  <div className="mt-1 text-center font-mono text-sm font-bold tracking-wider text-slate-800">{code}</div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
