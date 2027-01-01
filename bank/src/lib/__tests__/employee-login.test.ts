import { afterEach, expect, it, vi } from "vitest";
import { buildInitialState } from "../initial";
import { ensureBankExtras } from "../bank";
import { execute, login, session, ticket, view } from "../server";
import { command } from "../command";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ loadKasaStaff: vi.fn(), loadKasaReceipts: vi.fn() }));
afterEach(() => vi.unstubAllEnvs());

const admin = { type: "admin", id: "admin", name: "Admin", role: "admin" } as const;
const teller = { type: "staff", id: "staff", name: "Teller", role: "teller" } as const;
function setup() {
  vi.stubEnv("BANK_CREDENTIAL_SECRET", "synthetic-credential-secret-12345678");
  vi.stubEnv("BANK_SESSION_SECRET", "synthetic-session-secret-123456789");
  const state = buildInitialState();
  ensureBankExtras(state);
  return state;
}

it("creates a visible employee account, changes its password and preserves the ledger", async () => {
  const state = setup();
  await execute(state, admin, command("createBankEmployee", { name: "Anna Test", role: "teller", pin: "1234", password: "first" }));
  const staff = state.staff[0];
  const client = state.clients[0];
  const account = state.accounts.find(a => a.id === staff.accountId)!;
  account.balance = 12345;
  const signed = login(state, "client", client.email, "first", "");
  const previousSession = ticket(state, signed);
  expect(signed.type).toBe("client");
  expect(login(state, "staff", "", "", "1234").type).toBe("staff");
  const reset = command("setEmployeeClientLogin", { staffId: staff.id, email: client.email, password: "second" });
  await expect(execute(state, teller, reset)).rejects.toThrow();
  await execute(state, admin, reset);
  ensureBankExtras(state);
  expect(() => login(state, "client", client.email, "first", "")).toThrow();
  expect(() => session(state, previousSession)).toThrow();
  expect(login(state, "client", client.email, "second", "").id).toBe(client.id);
  expect(login(state, "staff", "", "", "1234").id).toBe(staff.id);
  const payload = view(state, admin).state;
  expect(payload.staff[0]).toMatchObject({ clientId: client.id, accountId: account.id });
  expect(payload.accounts.find(a => a.id === account.id)?.balance).toBe(12345);
  expect(payload.clients[0]).not.toHaveProperty("password");
  expect(payload.staff[0]).not.toHaveProperty("pin");
});

it("adds a missing profile and account once, only on explicit setup", async () => {
  const state = setup();
  state.staff.push({ ...teller, accountId: "", pin: "" });
  const change = command("setEmployeeClientLogin", { staffId: teller.id, email: "example@bank.test", password: "example" });
  await execute(state, admin, change);
  const id = state.staff[0].accountId;
  await execute(state, admin, change);
  expect(state.clients).toHaveLength(1);
  expect(state.accounts.filter(a => a.ownerType === "client")).toHaveLength(1);
  expect(state.staff[0].accountId).toBe(id);
});
