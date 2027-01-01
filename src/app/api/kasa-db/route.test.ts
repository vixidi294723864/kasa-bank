import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

vi.mock("@/lib/kasa-pin-server", () => ({
  sessionHash: () => "synthetic-session",
  rpc: async () => [{ role: "seller" }],
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([["PATCH", 204], ["PATCH", 205], ["GET", 304], ["HEAD", 200]] as const)(
  "forwards %s with bodyless status %s",
  async (method, status) => {
    vi.stubEnv("KASA_SUPABASE_URL", "https://upstream.invalid");
    vi.stubEnv("KASA_SUPABASE_SERVICE_KEY", "synthetic");
    const fetchMock = vi.fn(async () => new Response(null, { status, headers: { "preference-applied": "return=minimal" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await POST(new NextRequest("http://localhost/api/kasa-db", {
      method: "POST",
      body: JSON.stringify({ method, path: "/rest/v1/stores?id=eq.synthetic", body: "{}" }),
    }));
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ method }));
    expect(response.status).toBe(status);
    expect(response.body).toBeNull();
    expect(response.headers.get("preference-applied")).toBe("return=minimal");
  },
);
