import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  identity: vi.fn(), work: vi.fn(), customer: vi.fn(), fetch: vi.fn(),
}));
vi.mock("@/lib/kasa-pin-server", () => ({
  useOnePin: true, requestAllowed: () => true, identity: mocks.identity,
  sessionHash: () => "synthetic-session", rpc: async () => true,
  kasaDb: () => ({ from: () => ({ select: () => ({ eq: (field: string, store: string) => ({
    eq: (key: string, number: string) => ({ maybeSingle: () => mocks.customer(field, store, key, number) }),
  }) }) }) }),
}));
vi.mock("@/lib/kasa-work-server", () => ({ loadWork: mocks.work }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("BANK_APP_URL", "https://bank.invalid");
  vi.stubEnv("BANK_API_KEY", "synthetic-bank-key-for-test-12345678");
  vi.stubEnv("KASA_BANK_STORE_ID", "shop");
  vi.stubEnv("KASA_ORIGIN", "http://localhost");
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.identity.mockResolvedValue({ staff_id: "staff", store_id: "shop", role: "seller" });
  mocks.work.mockResolvedValue({ status: async () => ({ maySell: true }) });
  mocks.customer.mockResolvedValue({ data: { id: "customer" }, error: null });
  mocks.fetch.mockImplementation(async () => Response.json({ ok: true }));
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function run(action = "loyalty-link") {
  const { POST } = await import("./route");
  return POST(new NextRequest("http://localhost/api/bank/" + action, {
    method: "POST", headers: { origin: "http://localhost", "x-bank-request": "1" }, body: JSON.stringify({ storeId: "spoofed", managerId: "spoofed",
      loyaltyCardNumber: "1234", cardNumber: "123456789", pin: "1234" }),
  }), { params: Promise.resolve({ path: [action] }) });
}

it.each(["seller", "manager", "owner"])("wiąże kartę w sklepie aktywnego operatora %s", async role => {
  mocks.identity.mockResolvedValue({ staff_id: "staff", store_id: "shop", role });
  expect((await run()).status).toBe(200);
  expect(mocks.customer).toHaveBeenCalledWith("store_id", "shop", "number", "1234");
  expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toMatchObject({ storeId: "shop", managerId: "staff" });
});

it.each(["viewer", "inne miejsce", "brak zmiany", "brak klienta", "brak sesji", "payouts", "taxes", "loyalty-charge", "loyalty-refund"])(
  "odrzuca niedozwolone wywołanie (%s)", async scenario => {
    if (scenario === "viewer") mocks.identity.mockResolvedValue({ store_id: "shop", role: "viewer" });
    if (scenario === "inne miejsce") mocks.identity.mockResolvedValue({ store_id: "other", role: "seller" });
    if (scenario === "brak zmiany") mocks.work.mockResolvedValue(null);
    if (scenario === "brak klienta") mocks.customer.mockResolvedValue({ data: null });
    if (scenario === "brak sesji") mocks.identity.mockResolvedValue(null);
    const action = ["payouts", "taxes", "loyalty-charge", "loyalty-refund"].includes(scenario) ? scenario : undefined;
    expect((await run(action)).status).toBeGreaterThanOrEqual(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  },
);

it("przekazuje odmowę banku bez dopisywania danych karty", async () => {
  mocks.fetch.mockImplementation(async () => Response.json({ ok: false, error: "Błędny PIN karty." }, { status: 400 }));
  const response = await run();
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ ok: false, error: "Błędny PIN karty." });
});
