import { useState } from "react";
import { Btn, Card, Field, Select, SectionTitle } from "./ui";
import { Entry, Form, money, Pin } from "./Operations";
import type { BankCtx } from "./ctx";
import * as bank from "@/lib/bank";
import { fmtPln, groupNumber } from "@/lib/format";

export function Administration({ ctx }: { ctx: BankCtx }) {
  const { state, run, busy } = ctx;
  const [id, select] = useState("");
  const client = state.clients.find((c) => c.id === id) ?? state.clients.at(-1);
  const accounts = client
    ? state.accounts.filter(
        (a) =>
          (a.ownerType === "client" && a.ownerId === client.id) ||
          (a.ownerType === "store" && client.kasaRole === "owner" && a.ownerId === client.kasaStoreId),
      )
    : [];
  return (
    <>
      <SectionTitle>Klienci i rachunki</SectionTitle>
      <Card className="p-5">
        <details open={!client}>
          <summary className="font-bold cursor-pointer mb-3">Nowy klient</summary>
          <Form
            ctx={ctx}
            label="Dodaj klienta"
            action={(s, n, get) => {
              const result = bank.createClient(
                s,
                {
                  name: get("name"),
                  email: get("email"),
                  phone: get("phone"),
                  password: get("password"),
                  pin: get("pin"),
                },
                n,
              );
              select(result.client.id);
              return "Dodano klienta. Login · " + result.client.email;
            }}
          >
            <Entry name="name" label="Imię i nazwisko" />
            <Entry name="email" label="E-mail (opcjonalny)" type="email" required={false} />
            <Entry name="phone" label="Telefon" required={false} />
            <Entry name="password" label="Hasło" type="password" minLength={4} />
            <Pin />
          </Form>
        </details>
      </Card>
      {client && (
        <>
          <Field label="Wybierz klienta">
            <Select value={client.id} onChange={(e) => select(e.target.value)}>
              {state.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.email}
                  {c.kasaStaffId ? " · KasaSklep" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <div key={client.id} className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5 space-y-3">
              <h3 className="font-bold">Dane klienta</h3>
              <Form
                ctx={ctx}
                label="Zapisz dane"
                action={(s, n, get) =>
                  bank.updateClient(s, {
                    clientId: client.id,
                    name: get("name"),
                    email: get("email"),
                    phone: get("phone"),
                    password: get("password"),
                    pin: get("pin"),
                  })
                }
              >
                <Entry label="Imię i nazwisko" name="name" readOnly={!!client.kasaStaffId} defaultValue={client.name} />
                <Entry label="E-mail" name="email" type="email" defaultValue={client.email} />
                <Entry label="Telefon" name="phone" defaultValue={client.phone} required={false} />
                <Entry label="Nowe hasło (opcjonalne)" name="password" type="password" minLength={4} required={false} />
                <Entry label="Nowy PIN (opcjonalny)" name="pin" type="password" pattern="[0-9]{4}" required={false} />
              </Form>
            </Card>
            <Card className="p-5 space-y-3">
              <h3 className="font-bold">Nowy rachunek</h3>
              <Form
                ctx={ctx}
                label="Otwórz konto"
                action={(s, n, get) =>
                  bank.openAccount(
                    s,
                    {
                      clientId: client.id,
                      kind: get("kind") as bank.Account["kind"],
                      name: get("name"),
                      parentId: get("parent") || null,
                    },
                    n,
                  ).message
                }
              >
                <Field label="Rodzaj">
                  <Select name="kind">
                    <option value="personal">Osobiste</option>
                    <option value="business">Firmowe</option>
                    <option value="savings">Oszczędnościowe</option>
                  </Select>
                </Field>
                <Entry label="Nazwa (opcjonalna)" name="name" required={false} />
                <Field label="Konto nadrzędne">
                  <Select name="parent">
                    <option value="">Bez powiązania</option>
                    {accounts
                      .filter((a) => a.kind === "business" && a.ownerType === "client" && a.status === "active")
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · …{a.number.slice(-4)}
                        </option>
                      ))}
                  </Select>
                </Field>
              </Form>
            </Card>
          </div>
          {accounts.map((a) => (
            <Card key={a.id} className="p-5 space-y-4">
              <h3 className="font-bold">
                {a.name} · {fmtPln(a.balance)} ·{" "}
                {{ active: "Aktywne", blocked: "Zablokowane", closed: "Zamknięte" }[a.status]}
              </h3>
              <p className="text-sm">
                {groupNumber(a.number)} {a.parentId && " · Subkonto " + accounts.find((p) => p.id === a.parentId)?.name}
              </p>
              <div className="flex flex-wrap gap-2">
                {(["active", "blocked", "closed"] as const)
                  .filter((status) => status !== a.status)
                  .map((status) => (
                    <Btn
                      key={status}
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (status !== "closed" || confirm("Zamknąć rachunek " + a.name + "?"))
                          void run((s) => bank.setAccountStatus(s, { accountId: a.id, status }));
                      }}
                    >
                      {{ active: "Aktywuj", blocked: "Zablokuj", closed: "Zamknij konto" }[status]}
                    </Btn>
                  ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Form
                  ctx={ctx}
                  label="Zapisz limit"
                  action={(s, n, get) =>
                    bank.setAccountDailyLimit(s, { accountId: a.id, dailyLimit: money(get("limit")) || null })
                  }
                >
                  <Entry label="Limit dzienny (0 bez limitu)" name="limit" defaultValue={(a.dailyLimit ?? 0) / 100} />
                </Form>
                {a.status === "active" && (
                  <Form
                    ctx={ctx}
                    label="Wydaj kartę"
                    action={(s, n, get) =>
                      bank.openCardForAccount(
                        s,
                        { accountId: a.id, pin: get("pin"), virtual: get("kind") === "virtual" },
                        n,
                      )
                    }
                  >
                    <Field label="Rodzaj karty">
                      <Select name="kind">
                        <option value="physical">Fizyczna</option>
                        <option value="virtual">Wirtualna</option>
                      </Select>
                    </Field>
                    <Pin />
                  </Form>
                )}
              </div>
            </Card>
          ))}
        </>
      )}
    </>
  );
}

export function Clock({ ctx }: { ctx: BankCtx }) {
  return (
    <Card className="space-y-4 p-5">
      <SectionTitle>Zegar banku · {ctx.now.toLocaleString("pl-PL")}</SectionTitle>
      <p>Zmiana czasu dotyczy całego banku, w tym rat, zleceń, lokat i kodów płatności.</p>
      <Form
        ctx={ctx}
        label="Ustaw tempo"
        action={(s, n, get) => {
          bank.setClockSpeed(s, Number(get("speed")));
          return "Tempo zegara · " + bank.SPEED_LABEL(s.clock.speed);
        }}
      >
        <Field label="Tempo">
          <Select name="speed" defaultValue={ctx.state.clock.speed}>
            {[0, 1, 60, 3600, 86400, 2592000].map((v) => (
              <option key={v} value={v}>
                {bank.SPEED_LABEL(v)}
              </option>
            ))}
          </Select>
        </Field>
      </Form>
      <Form
        ctx={ctx}
        label="Przesuń zegar"
        action={(s, n, get) => {
          bank.advanceClock(s, Number(get("count")) * Number(get("unit")));
          return "Przesunięto zegar. " + bank.runAutomation(s).join(" ");
        }}
      >
        <Entry name="count" label="Przesunięcie w przód" type="number" min={1} max={3650} defaultValue={1} />
        <Field label="Jednostka">
          <Select name="unit" defaultValue="86400000">
            <option value="60000">Minuty</option>
            <option value="3600000">Godziny</option>
            <option value="86400000">Dni</option>
          </Select>
        </Field>
      </Form>
    </Card>
  );
}

export function Assessment({ loan, rate }: { loan: bank.Loan; rate: number }) {
  const a = bank.assessLoanFor({ ...loan, ratePercent: rate });
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
      <p>
        {loan.age} lat · {bank.MARITAL_LABEL[loan.maritalStatus]} · na utrzymaniu {loan.dependents} ·{" "}
        {bank.EMPLOYMENT_LABEL[loan.employmentType]} · staż {loan.employmentYears} lat
      </p>
      <p>
        Dochód {fmtPln(loan.monthlyIncome)} · zobowiązania {fmtPln(loan.otherObligations)} · majątek{" "}
        {fmtPln(loan.assetsValue)}
      </p>
      <b>
        Spłacalność {a.affordabilityPercent}% · DTI {a.dtiPercent}% · ryzyko {a.riskPercent}% · ocena {a.rating}
      </b>
      <progress
        aria-label="Spłacalność"
        className="block w-full accent-red-600"
        value={a.affordabilityPercent}
        max={100}
      />
      <p>
        Rata {fmtPln(a.monthlyInstallment)} · {a.recommendation}
      </p>
    </div>
  );
}
