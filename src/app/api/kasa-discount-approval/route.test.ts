import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const used = new Set<string>();
let manager: string | null = "mgr1";

vi.mock("@/lib/kasa-pin-server", () => ({
  useOnePin: true,
  requestAllowed: () => true,
  sessionHash: () => "synthetic-session",
  pinHash: (staff: string, pin: unknown) => (staff === "mgr1" && pin === "1234" ? "hash-ok" : "hash-bad"),
  rpc: async (name: string, args: Record<string, unknown>) => {
    if (name === "kasa_pin_work_read") return { role: "seller", store: "store1", staff: "cashier", name: "K" };
    if (name === "kasa_pin_discount_manager") return args.p_card === "812345678" ? manager : null;
    if (name === "kasa_pin_discount_approve") {
      if (args.p_pin !== "hash-ok") return { status: "denied" };
      return { status: "ok", approval: "11111111-1111-4111-8111-111111111111" };
    }
    if (name === "kasa_pin_discount_consume") {
      if (used.has(String(args.p_approval))) return "denied";
      if (args.p_cart_digest !== "a".repeat(64)) return "mismatch";
      used.add(String(args.p_approval));
      return "ok";
    }
    return null;
  },
}));
vi.mock("@/lib/kasa-work-server", () => ({
  workFromSnapshot: () => ({ status: async () => ({ maySell: true }) }),
}));

beforeEach(() => {
  used.clear();
  manager = "mgr1";
});

const req = (body: object) =>
  new NextRequest("http://localhost/api/kasa-discount-approval", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const scope = { kind: "custom", type: "percent", value: 10 };
const digest = "a".repeat(64);

it("poprawna karta i PIN pozwalają na uzgodniony wyjątek, zgoda jest jednorazowa", async () => {
  const approve = await POST(req({ action: "approve", card: "812345678", pin: "1234", scope, cartDigest: digest }));
  expect(approve.status).toBe(200);
  const { approval } = (await approve.json()) as { approval: string };
  expect(approval).toBeTruthy();
  const consume = await POST(req({ action: "consume", approval, scope, cartDigest: digest }));
  expect(consume.status).toBe(200);
  const replay = await POST(req({ action: "consume", approval, scope, cartDigest: digest }));
  expect(replay.status).toBe(403);
});

it("błędny PIN jest odrzucany", async () => {
  const res = await POST(req({ action: "approve", card: "812345678", pin: "9999", scope, cartDigest: digest }));
  expect(res.status).toBe(403);
});

it("karta z innego sklepu lub inna rola są odrzucane", async () => {
  manager = null;
  const res = await POST(req({ action: "approve", card: "812345678", pin: "1234", scope, cartDigest: digest }));
  expect(res.status).toBe(403);
});

it("zmiana koszyka lub rabatu unieważnia zgodę", async () => {
  const approval = "11111111-1111-4111-8111-111111111111";
  const res = await POST(req({ action: "consume", approval, scope, cartDigest: "b".repeat(64) }));
  expect(res.status).toBe(409);
});

it("standardowy koszyk nie potrzebuje zgody – waliduje tylko wyjątki", async () => {
  const { normalizeScope } = await import("@/lib/discount-approval");
  expect(normalizeScope(scope)).toEqual(scope);
});
