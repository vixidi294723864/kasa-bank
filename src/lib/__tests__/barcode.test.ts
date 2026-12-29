import { describe, expect, it } from "vitest";
import { code128Bars, code128Widths, ean13CheckDigit, isValidEan13, makeEan13, normalizeScanned, CODE128_PATTERNS } from "@/lib/barcode";
import { hashSecret, sha256Hex } from "@/lib/hash";
import seedCatalog from "@/data/seed-catalog.json";

describe("Code 128", () => {
  it("ma 107 wzorców o poprawnych długościach", () => {
    expect(CODE128_PATTERNS).toHaveLength(107);
    CODE128_PATTERNS.forEach((p, i) => {
      const sum = [...p].reduce((s, c) => s + Number(c), 0);
      expect(sum).toBe(i === 106 ? 13 : 11);
    });
  });

  it("koduje cyfry: start B + znaki + suma kontrolna + stop", () => {
    // "12345678" – 8 znaków. Szerokość = 11 * (1 start + 8 znaków + 1 suma) + 13 stop = 123 moduły.
    const widths = code128Widths("12345678");
    expect(widths.reduce((s, w) => s + w, 0)).toBe(123);
    expect(widths.length).toBe(10 * 6 + 7);
    // Pierwszy wzorzec to Start B (211214).
    expect(widths.slice(0, 6).join("")).toBe("211214");
    // Ostatni wzorzec to Stop (2331112).
    expect(widths.slice(-7).join("")).toBe("2331112");
  });

  it("suma kontrolna jest poprawna", () => {
    // Dla "A": Start B = 104, wartość "A" = 33, suma = (104 + 33*1) % 103 = 137 % 103 = 34.
    const w = code128Widths("A");
    expect(w.slice(0, 6).join("")).toBe(CODE128_PATTERNS[104]); // start B
    expect(w.slice(6, 12).join("")).toBe(CODE128_PATTERNS[33]); // "A"
    expect(w.slice(12, 18).join("")).toBe(CODE128_PATTERNS[34]); // suma kontrolna
    expect(w.slice(18).join("")).toBe(CODE128_PATTERNS[106]); // stop
  });

  it("zwraca kreski i liczbę modułów", () => {
    const { bars, modules } = code128Bars("12345678");
    expect(modules).toBe(123);
    expect(bars.length).toBe(10 * 3 + 4);
    // Kreski nie nachodzą na siebie i mieszczą się w szerokości.
    for (let i = 0; i < bars.length; i++) {
      expect(bars[i].w).toBeGreaterThan(0);
      if (i > 0) expect(bars[i].x).toBeGreaterThanOrEqual(bars[i - 1].x + bars[i - 1].w);
    }
    expect(bars[bars.length - 1].x + bars[bars.length - 1].w).toBe(123);
  });
});

describe("EAN-13", () => {
  it("liczy cyfrę kontrolną", () => {
    expect(ean13CheckDigit("590123412345")).toBe(7);
    expect(makeEan13("590123412345")).toBe("5901234123457");
    expect(isValidEan13("5901234123457")).toBe(true);
    expect(isValidEan13("5901234123458")).toBe(false);
    expect(isValidEan13("123")).toBe(false);
  });

  it("kody kreskowe w katalogu produktów są poprawnymi i unikalnymi EAN-13", () => {
    const products = (seedCatalog as { products: { name: string; barcode: string | null; image: string; byWeight: boolean }[] }).products;
    expect(products.length).toBeGreaterThanOrEqual(1000);
    expect(products.length).toBeLessThanOrEqual(2000);
    const seen = new Set<string>();
    for (const p of products) {
      if (p.barcode === null) {
        expect(p.byWeight || p.barcode === null).toBe(true);
        continue;
      }
      expect(isValidEan13(p.barcode), `${p.name}: ${p.barcode}`).toBe(true);
      expect(seen.has(p.barcode), `duplikat ${p.barcode}`).toBe(false);
      seen.add(p.barcode);
    }
    // Większość produktów pakowanych ma kod kreskowy, produkty na wagę nie mają.
    expect(seen.size).toBeGreaterThan(700);
    expect(products.filter((p) => p.byWeight && p.barcode).length).toBe(0);
  });

  it("normalizuje zeskanowany kod", () => {
    expect(normalizeScanned(" 590 123-456 ")).toBe("590123456");
  });
});

describe("SHA-256", () => {
  it("zgadza się ze znanymi skrótami", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    // Wartości użyte w supabase/schema.sql dla kont demo.
    expect(hashSecret("admin123")).toBe("4dc66699444eeb254e13eb82f4b16eb9ec55fd0e67d9586fb1732735b141bdb6");
    expect(hashSecret("sklep123")).toBe("bcef309e7d32f54ae5d58564fb5dc7b2635445e0c21e68a6f6a2000c3d8b9f1c");
    expect(hashSecret("0000")).toBe("553a0111279787b87d96c74f63a27980e97f3136d536e37bd804bef27d90a472");
    expect(hashSecret("1111")).toBe("5d4552c891021a0f412734a1e7e0e37e471b824004d68e6e0112216044a9f87d");
    expect(hashSecret("2222")).toBe("637c2cb42eca9b8e880f3498d4fd3c9910e1c8f11d5d1268f174adafd0d79adb");
    expect(hashSecret("3333")).toBe("9e5e0a231ab8fa5e93d047f2e39a86d4fe9eae82876d69e491bd748a6e5092a8");
  });
});
