import { describe, test, expect } from "bun:test";
import { generateOrderCode } from "../../src/lib/order-code";

describe("generateOrderCode", () => {
  test("selalu berformat ORD- + 8 karakter dari alphabet tanpa I/O/0/1", () => {
    const validPattern = /^ORD-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;
    const forbiddenChars = /[IO01]/;

    for (let i = 0; i < 500; i++) {
      const code = generateOrderCode();
      expect(code).toHaveLength(12);
      expect(code).toMatch(validPattern);
      expect(code.slice(4)).not.toMatch(forbiddenChars);
    }
  });

  test("menghasilkan kode acak yang bervariasi antar pemanggilan", () => {
    const samples = new Set<string>();
    for (let i = 0; i < 100; i++) {
      samples.add(generateOrderCode());
    }
    expect(samples.size).toBeGreaterThan(95);
  });
});
