import type { ReactNode, InputHTMLAttributes } from "react";
import { Btn, Card, Field, Input, Select } from "./ui";
import { parsePln, fmtPln, groupNumber } from "@/lib/format";
import * as bank from "@/lib/bank";
import type { BankCtx } from "./ctx";
import { CardView } from "./parts";

export function Form({
  ctx,
  action,
  children,
  label,
}: {
  ctx: BankCtx;
  label: string;
  children: ReactNode;
  action: (s: bank.BankState, now: Date, get: (name: string) => string) => string;
}) {
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void ctx.run((s, n) => action(s, n, (k) => String(data.get(k) ?? "").trim()));
      }}
    >
      {children}
      <Btn disabled={ctx.busy}>{label}</Btn>
    </form>
  );
}
export function Entry({
  name,
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) {
  return (
    <Field label={label}>
      <Input name={name} required {...props} />
    </Field>
  );
}
export function Pin() {
  return (
    <Entry label="PIN (4 cyfry)" name="pin" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} type="password" />
  );
}
export function money(value: string) {
  const amount = parsePln(value);
  if (amount === null || !Number.isSafeInteger(amount)) throw Error("Podaj poprawną kwotę w złotych.");
  return amount;
}
export function Cards({ ctx, accountId }: { ctx: BankCtx; accountId?: string }) {
  const { state, actor, busy, run } = ctx;
  const cards = state.cards.filter((c) => !accountId || c.accountId === accountId);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {accountId && (
        <Card className="p-5 space-y-3">
          <h3 className="font-bold">Nowa karta wirtualna</h3>
          <Form
            ctx={ctx}
            label="Utwórz kartę"
            action={(s, n, get) => bank.createVirtualCard(s, { clientId: actor.id, accountId, pin: get("pin") }, n)}
          >
            <Pin />
          </Form>
        </Card>
      )}
      {cards.map((c) => (
        <div key={c.id} className="space-y-2">
          <CardView
            card={c}
            accountName={
              (c.virtual ? "Wirtualna" : "Fizyczna") + " · " + state.accounts.find((a) => a.id === c.accountId)?.name
            }
            busy={busy}
            onToggle={() =>
              void run((s) => bank.setCardActive(s, { cardId: c.id, active: !c.active, actorId: actor.id }))
            }
          />
          <details className="rounded-xl bg-white p-3">
            <summary className="cursor-pointer font-bold text-sm">Zmień limity karty</summary>
            <Form
              ctx={ctx}
              label="Zapisz limity"
              action={(s, n, get) =>
                bank.setCardLimits(s, {
                  cardId: c.id,
                  limitSingle: money(get("single")),
                  limitDaily: money(get("daily")),
                })
              }
            >
              <Entry label="Na transakcję (zł)" name="single" defaultValue={c.limitSingle / 100} />
              <Entry label="Dziennie (zł)" name="daily" defaultValue={c.limitDaily / 100} />
            </Form>
          </details>
        </div>
      ))}
      {!cards.length && <Card className="p-5">Brak kart.</Card>}
    </div>
  );
}
export function Orders({ ctx }: { ctx: BankCtx }) {
  const { state, activeAccountId: accountId, actor, run, busy } = ctx;
  return (
    <Card className="space-y-4 p-5">
      <h2 className="font-bold">Zlecenia przelewów</h2>
      <Form
        ctx={ctx}
        label="Zaplanuj przelew"
        action={(s, n, get) => {
          const input = {
            clientId: actor.id,
            accountId,
            toNumber: get("to"),
            amount: money(get("amount")),
            title: get("title"),
          };
          return get("mode") === "once"
            ? bank.createScheduledTransfer(s, { ...input, dueDate: get("date") }, n)
            : bank.createStandingOrder(s, { ...input, firstDate: get("date") }, n);
        }}
      >
        <Entry label="Konto odbiorcy" name="to" />
        <Entry label="Kwota (zł)" name="amount" inputMode="decimal" />
        <Entry label="Tytuł" name="title" />
        <Field label="Częstotliwość">
          <Select name="mode">
            <option value="once">Jednorazowo</option>
            <option value="monthly">Co miesiąc</option>
          </Select>
        </Field>
        <Entry label="Pierwsza płatność" type="date" name="date" min={bank.dayKey(ctx.now)} />
      </Form>
      {state.scheduled
        .filter((x) => x.accountId === accountId)
        .map((x) => (
          <div key={x.id} className="border-t pt-3 text-sm">
            {x.dueDate} · {x.title} · {groupNumber(x.toNumber)} · <b>{fmtPln(x.amount)}</b> ·{" "}
            {{ planned: "Zaplanowany", done: "Wykonany", failed: "Nieudany", cancelled: "Anulowany" }[x.status]}{" "}
            {x.note}{" "}
            {x.status === "planned" && (
              <Btn
                size="sm"
                disabled={busy}
                variant="secondary"
                onClick={() => void run((s) => bank.cancelScheduledTransfer(s, { scheduledId: x.id }))}
              >
                Anuluj
              </Btn>
            )}
          </div>
        ))}
      {state.standing
        .filter((x) => x.accountId === accountId)
        .map((x) => (
          <div key={x.id} className="border-t pt-3 text-sm">
            Co miesiąc · {x.title} · {groupNumber(x.toNumber)} · <b>{fmtPln(x.amount)}</b> ·{" "}
            {x.active ? (
              <>
                {x.nextDate}{" "}
                <Btn
                  size="sm"
                  disabled={busy}
                  variant="secondary"
                  onClick={() => void run((s) => bank.cancelStandingOrder(s, { standingId: x.id }))}
                >
                  Anuluj stałe
                </Btn>
              </>
            ) : (
              "Anulowane"
            )}
          </div>
        ))}
    </Card>
  );
}
export function Invoices({ ctx }: { ctx: BankCtx }) {
  const { activeAccountId: accountId, state, actor, run, busy } = ctx;
  return (
    <Card className="space-y-4 p-5">
      <h2 className="font-bold">Faktury do zapłaty z konta firmowego</h2>
      <Form
        ctx={ctx}
        label="Dodaj fakturę"
        action={(s, n, get) =>
          bank.createInvoice(
            s,
            {
              accountId,
              clientId: actor.id,
              number: get("number"),
              contractor: get("name"),
              contractorNumber: get("to"),
              amountNet: money(get("net")),
              vatRate: Number(get("vat")),
              dueDate: get("due"),
            },
            n,
          )
        }
      >
        <Entry label="Numer (domyślnie automatyczny)" name="number" required={false} />
        <Entry label="Kontrahent" name="name" />
        <Entry label="Konto kontrahenta do przelewu" name="to" />
        <Entry label="Netto (zł)" name="net" inputMode="decimal" />
        <Field label="VAT">
          <Select name="vat">
            {[23, 8, 5, 0].map((v) => (
              <option key={v} value={v}>
                {v}%
              </option>
            ))}
          </Select>
        </Field>
        <Entry name="due" label="Termin płatności" type="date" />
      </Form>
      {state.invoices
        .filter((x) => x.accountId === accountId)
        .map((x) => (
          <div className="border-t pt-3" key={x.id}>
            {x.number} · {x.contractor} · {x.dueDate} · {fmtPln(x.amountNet)} + {x.vatRate}% VAT ·{" "}
            <b>{fmtPln(x.amountGross)}</b>{" "}
            {x.status === "paid" ? (
              "Opłacona"
            ) : (
              <Btn
                size="sm"
                disabled={busy || !x.contractorNumber}
                onClick={() => void run((s, n) => bank.payInvoice(s, { invoiceId: x.id }, n))}
              >
                Zapłać fakturę
              </Btn>
            )}
          </div>
        ))}
    </Card>
  );
}
