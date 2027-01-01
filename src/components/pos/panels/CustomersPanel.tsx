"use client";

// Klienci programu lojalnościowego. Właściciel dodaje, usuwa i zmienia saldo punktów; menedżer tylko podgląda.
import { Coins, Pencil, Plus, RefreshCw, Search, Trash2, UserPlus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Field, Input, Modal, cx } from "@/components/ui";
import { customerNumber, newId } from "@/lib/ids";
import { fmtDate, fmtPoints, round2 } from "@/lib/money";
import type { Customer } from "@/lib/types";
import type { PosCtx } from "../ctx";

interface FormState {
  id?: string;
  firstName: string;
  lastName: string;
  number: string;
  points: string;
}

export function CustomersPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, customers, setCustomers, staff, toast } = pos;
  const isOwner = staff.role === "owner";
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<FormState | null>(null);
  const [pointsCustomer, setPointsCustomer] = useState<Customer | null>(null);
  const [pointsValue, setPointsValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loyaltyNumber, setLoyaltyNumber] = useState("");
  const [bankCard, setBankCard] = useState("");
  const [bankPin, setBankPin] = useState("");
  const [loyaltyMsg, setLoyaltyMsg] = useState("");
  const [loyaltyBusy, setLoyaltyBusy] = useState(false);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...customers]
      .filter((c) => !q || c.number.includes(q) || `${c.firstName} ${c.lastName}`.toLowerCase().includes(q))
      .sort((a, b) => a.lastName.localeCompare(b.lastName, "pl"));
  }, [customers, query]);

  const totalPoints = customers.reduce((s, c) => s + c.points, 0);

  function openAdd() {
    setError("");
    setForm({ firstName: "", lastName: "", number: customerNumber(), points: "0" });
  }
  function openEdit(c: Customer) {
    setError("");
    setForm({ id: c.id, firstName: c.firstName, lastName: c.lastName, number: c.number, points: String(c.points).replace(".", ",") });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    const number = form.number.replace(/\D/g, "");
    if (firstName.length < 2 || lastName.length < 2) {
      setError("Podaj imię i nazwisko klienta.");
      return;
    }
    if (number.length < 4) {
      setError("Numer identyfikatora musi mieć co najmniej 4 cyfry.");
      return;
    }
    if (customers.some((c) => c.number === number && c.id !== form.id)) {
      setError("Klient z takim numerem identyfikatora już istnieje.");
      return;
    }
    const pts = Number(form.points.replace(",", "."));
    if (!Number.isFinite(pts) || pts < 0) {
      setError("Saldo punktów musi być liczbą nieujemną.");
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        const prev = customers.find((c) => c.id === form.id);
        if (!prev) return;
        const next: Customer = { ...prev, firstName, lastName, number, points: round2(pts) };
        await backend.saveCustomer(next);
        setCustomers((l) => l.map((c) => (c.id === next.id ? next : c)));
        toast("Zapisano dane klienta.");
      } else {
        const created: Customer = {
          id: newId("cus"),
          storeId: store.id,
          firstName,
          lastName,
          number,
          points: round2(pts),
          createdAt: new Date().toISOString(),
        };
        await backend.saveCustomer(created);
        setCustomers((l) => [...l, created]);
        toast(`Dodano klienta: ${created.firstName} ${created.lastName}.`);
      }
      setForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać.");
    } finally {
      setSaving(false);
    }
  }

  async function savePoints(e: React.FormEvent) {
    e.preventDefault();
    if (!pointsCustomer) return;
    setError("");
    const pts = Number(pointsValue.replace(",", "."));
    if (!Number.isFinite(pts) || pts < 0) {
      setError("Podaj poprawną liczbę punktów (np. 25,50).");
      return;
    }
    const next = { ...pointsCustomer, points: round2(pts) };
    setSaving(true);
    try {
      await backend.saveCustomer(next);
      setCustomers((l) => l.map((c) => (c.id === next.id ? next : c)));
      toast(`Zmieniono saldo: ${next.firstName} ${next.lastName} → ${fmtPoints(next.points)}.`);
      setPointsCustomer(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać.");
    } finally {
      setSaving(false);
    }
  }

  async function linkLoyalty() {
    setLoyaltyBusy(true);
    setLoyaltyMsg("");
    try {
      const { bankLinkLoyalty } = await import("@/lib/bank-integration");
      const r = await bankLinkLoyalty({ loyaltyCardNumber: loyaltyNumber.trim(), cardNumber: bankCard.trim(), pin: bankPin.trim() });
      const c = customers.find((x) => x.number === loyaltyNumber.trim());
      if (c) {
        const next = { ...c, bankLinked: true };
        await backend.saveCustomer(next);
        setCustomers((l) => l.map((x) => (x.id === next.id ? next : x)));
      }
      setLoyaltyMsg(r.message);
      toast(r.message);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("loyalty-link-changed", { detail: { loyaltyCardNumber: loyaltyNumber.trim() } }));
    } catch (e) {
      setLoyaltyMsg(e instanceof Error ? e.message : "Nie udało się powiązać karty.");
    } finally {
      setLoyaltyBusy(false);
    }
  }

  async function unlinkLoyalty() {
    setLoyaltyBusy(true);
    setLoyaltyMsg("");
    try {
      const { bankUnlinkLoyalty } = await import("@/lib/bank-integration");
      const r = await bankUnlinkLoyalty({ loyaltyCardNumber: loyaltyNumber.trim() });
      const c = customers.find((x) => x.number === loyaltyNumber.trim());
      if (c) {
        const next = { ...c, bankLinked: false };
        await backend.saveCustomer(next);
        setCustomers((l) => l.map((x) => (x.id === next.id ? next : x)));
      }
      setLoyaltyMsg(r.message);
      toast(r.message);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("loyalty-link-changed", { detail: { loyaltyCardNumber: loyaltyNumber.trim() } }));
    } catch (e) {
      setLoyaltyMsg(e instanceof Error ? e.message : "Nie udało się zdjąć powiązania.");
    } finally {
      setLoyaltyBusy(false);
    }
  }

  async function remove(c: Customer) {
    if (!confirm(`Usunąć klienta „${c.firstName} ${c.lastName}” (nr ${c.number})? Historia paragonów zostanie zachowana.`)) return;
    try {
      await backend.deleteCustomer(c.id);
      setCustomers((l) => l.filter((x) => x.id !== c.id));
      toast("Klient został usunięty.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Nie udało się usunąć.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <Users className="h-6 w-6 text-emerald-600" /> {isOwner ? "Klienci programu lojalnościowego" : "Użytkownicy programu"}
          </h1>
          <p className="text-sm text-slate-500">
            {customers.length} klientów · łącznie <b className="text-slate-700">{fmtPoints(totalPoints)}</b>
            {!isOwner ? " · podgląd (bez edycji)" : ""}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj: nazwisko lub numer" className="pl-10" />
          </div>
          {isOwner ? (
            <Btn onClick={openAdd}>
              <UserPlus className="h-5 w-5" /> Dodaj klienta
            </Btn>
          ) : null}
        </div>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Users className="h-10 w-10" />} title="Brak klientów" text={isOwner ? "Dodaj pierwszego klienta przyciskiem „Dodaj klienta”." : "Właściciel nie dodał jeszcze klientów."} />
        </Card>
      ) : (
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/70">
          <div className="hidden grid-cols-[1.6fr_1.1fr_0.9fr_0.9fr] gap-3 border-b border-slate-100 px-5 py-3 text-xs font-bold uppercase tracking-wide text-slate-400 md:grid">
            <span>Imię i nazwisko</span>
            <span>Identyfikator</span>
            <span>Punkty</span>
            <span className="text-right">Akcje</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {list.map((c) => (
              <li key={c.id} className="grid grid-cols-1 gap-2 px-5 py-3 md:grid-cols-[1.5fr_1fr_0.8fr_1.35fr] md:items-center md:gap-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-extrabold text-emerald-700">
                    {(c.firstName[0] ?? "") + (c.lastName[0] ?? "")}
                  </div>
                  <div>
                    <div className="font-bold text-slate-900">
                      {c.firstName} {c.lastName}
                    </div>
                    <div className="text-xs text-slate-400">od {fmtDate(c.createdAt)}</div>
                  </div>
                </div>
                <div className="font-mono text-sm font-semibold text-slate-700">{c.number}</div>
                <div>
                  <Badge color="emerald">
                    <Coins className="h-3 w-3" /> {fmtPoints(c.points)}
                  </Badge>
                </div>
                {isOwner ? (
                  <div className={cx("flex flex-wrap gap-1.5 md:justify-end")}>
                    <Btn size="sm" variant="secondary" onClick={() => { setPointsCustomer(c); setPointsValue(String(c.points).replace(".", ",")); setError(""); }}>
                      <RefreshCw className="h-3.5 w-3.5" /> Saldo
                    </Btn>
                    <Btn size="sm" variant="secondary" onClick={() => openEdit(c)}>
                      <Pencil className="h-3.5 w-3.5" /> Edytuj
                    </Btn>
                    <Btn size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => remove(c)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Btn>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 md:text-right">tylko podgląd</div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Dodawanie / edycja */}
      <Modal open={form !== null} onClose={() => (!saving ? setForm(null) : undefined)} title={form?.id ? "Edytuj klienta" : "Nowy klient"} subtitle="Kod kreskowy karty powstaje automatycznie z numeru identyfikatora.">
        {form ? (
          <form onSubmit={save} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Imię">
                <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </Field>
              <Field label="Nazwisko">
                <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </Field>
              <Field label="Numer identyfikatora (ciąg cyfr)" hint="Z niego powstaje kod kreskowy karty lojalnościowej.">
                <div className="flex gap-2">
                  <Input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value.replace(/\D/g, "").slice(0, 16) })} className="font-mono" />
                  {!form.id ? (
                    <Btn type="button" variant="secondary" onClick={() => setForm({ ...form, number: customerNumber() })} title="Losuj numer">
                      <RefreshCw className="h-4 w-4" />
                    </Btn>
                  ) : null}
                </div>
              </Field>
              <Field label="Saldo punktów (1 pkt = 1 zł)">
                <Input inputMode="decimal" value={form.points} onChange={(e) => setForm({ ...form, points: e.target.value.replace(/[^\d.,]/g, "") })} />
              </Field>
            </div>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Btn type="button" variant="secondary" onClick={() => setForm(null)} disabled={saving}>
                Anuluj
              </Btn>
              <Btn type="submit" disabled={saving}>
                {form.id ? "Zapisz zmiany" : "Dodaj klienta"}
              </Btn>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Zmiana salda */}
      <Modal open={pointsCustomer !== null} onClose={() => setPointsCustomer(null)} title="Zmień saldo punktów" subtitle={pointsCustomer ? `${pointsCustomer.firstName} ${pointsCustomer.lastName} · nr ${pointsCustomer.number}` : ""} size="sm">
        {pointsCustomer ? (
          <form onSubmit={savePoints} className="flex flex-col gap-4">
            <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
              Obecne saldo: <b>{fmtPoints(pointsCustomer.points)}</b>
            </div>
            <Field label="Nowe saldo punktów" hint="1 punkt = 1 zł rabatu. Możesz też dopisać punkty ręcznie, np. za urodziny.">
              <Input inputMode="decimal" value={pointsValue} onChange={(e) => setPointsValue(e.target.value.replace(/[^\d.,]/g, ""))} className="text-center text-xl font-bold" />
            </Field>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Btn type="button" variant="secondary" onClick={() => setPointsCustomer(null)} disabled={saving}>
                Anuluj
              </Btn>
              <Btn type="submit" disabled={saving}>
                <Plus className="h-4 w-4" /> Zapisz saldo
              </Btn>
            </div>
          </form>
        ) : null}
      </Modal>

      <Card className="p-5 space-y-3 mt-4">
        <h2 className="text-lg font-extrabold">Powiązanie karty lojalnościowej z kontem bankowym</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Numer karty lojalnościowej">
            <Input value={loyaltyNumber} onChange={(e) => setLoyaltyNumber(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Numer karty bankowej (lub kod kreskowy)">
            <Input value={bankCard} onChange={(e) => setBankCard(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="PIN karty bankowej">
            <Input type="password" value={bankPin} onChange={(e) => setBankPin(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          </Field>
        </div>
        {loyaltyMsg ? <Alert tone="success">{loyaltyMsg}</Alert> : null}
        <div className="flex gap-2">
          <Btn onClick={() => void linkLoyalty()} disabled={loyaltyBusy}>
            Powiąż
          </Btn>
          <Btn variant="secondary" onClick={() => void unlinkLoyalty()} disabled={loyaltyBusy}>
            Zdejmij powiązanie
          </Btn>
        </div>
      </Card>
    </div>
  );
}
