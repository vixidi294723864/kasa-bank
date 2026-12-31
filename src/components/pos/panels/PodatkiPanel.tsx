"use client";

// Zakładka „Podatki”: przygotowane miejsce pod integrację z bankiem BankSawrk (jeszcze nie połączone).
// Tu będą podatki sklepu (VAT z paragonów, PIT, ZUS), statystyki i płatność z konta firmowego.
import { Landmark, ReceiptText, Wallet } from "lucide-react";
import { Alert, Badge, Card } from "@/components/ui";
import { BANK_APP_URL, BANK_INTEGRATION_MESSAGE, BANK_STORE_ACCOUNT_NUMBER } from "@/lib/bank-integration";
import type { PosCtx } from "../ctx";

export function PodatkiPanel({ pos }: { pos: PosCtx }) {
  const isOwner = pos.staff.role === "owner";
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Podatki sklepu</h1>
        <p className="mt-0.5 text-sm text-slate-500">Miejsce pod integrację z bankiem BankSawrk. Na razie tylko przygotowane, jeszcze nie połączone.</p>
      </div>
      <Alert tone="info">{BANK_INTEGRATION_MESSAGE}</Alert>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <ReceiptText className="h-4 w-4 text-emerald-600" /> VAT z paragonów kasy
            <Badge color="amber">wkrótce</Badge>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Po połączeniu z bankiem policzymy VAT (23% wliczone w cenę) z paragonów kasy za wybrany miesiąc i pokażemy go w
            zakładce „Podatki” w banku. Teraz podatki policzysz w banku: zaloguj się jako menedżer i wybierz „Podatki”.
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Wallet className="h-4 w-4 text-emerald-600" /> Płatność z konta firmowego
            <Badge color="amber">wkrótce</Badge>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Płatność podatku będzie szła z konta firmowego sklepu w banku: <span className="font-mono text-xs">{BANK_STORE_ACCOUNT_NUMBER}</span>.
          </p>
        </Card>
      </div>

      {isOwner ? (
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Landmark className="h-4 w-4 text-emerald-600" /> Zlecenie wypłat pracowników
            <Badge color="amber">wkrótce</Badge>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Przycisk zlecenia wypłat (na podstawie tabeli „Wypłaty”) pojawi się tutaj po połączeniu z bankiem. Wzajemne wypłaty
            pracowników banku ustawiasz w banku jako menedżer.
          </p>
          <button
            type="button"
            disabled
            className="mt-3 inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-bold text-slate-400"
            title={BANK_INTEGRATION_MESSAGE}
          >
            Zleć wypłaty pracowników (wkrótce)
          </button>
        </Card>
      ) : null}

      <p className="px-1 text-xs font-medium text-slate-500">
        Bank BankSawrk: <a className="font-semibold text-emerald-700 underline" href={BANK_APP_URL} target="_blank" rel="noreferrer">{BANK_APP_URL}</a>.
        Integracja (płatność kartą przez bank, zlecenie wypłat, podatki) będzie włączona w następnym kroku.
      </p>
    </div>
  );
}
