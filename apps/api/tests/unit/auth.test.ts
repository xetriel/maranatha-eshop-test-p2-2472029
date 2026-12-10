import { describe, test, expect } from "bun:test";
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  adminPasswordMatches,
  adminToken,
} from "../../src/lib/auth";
import type { Env } from "../../src/env";

describe("adminToken", () => {
  test("stabil untuk secret yang sama", () => {
    const first = adminToken("secret-a");
    const second = adminToken("secret-a");
    expect(first).toBe(second);
    expect(first.length).toBeGreaterThan(0);
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
  });

  test("menghasilkan token berbeda untuk secret yang berbeda", () => {
    expect(adminToken("secret-a")).not.toBe(adminToken("secret-b"));
  });
});

describe("adminPasswordMatches", () => {
  test("mengembalikan true untuk password yang sama persis", () => {
    expect(adminPasswordMatches("admin123", "admin123")).toBe(true);
    expect(adminPasswordMatches("", "")).toBe(true);
  });

  test("mengembalikan false untuk password salah dengan panjang sama", () => {
    expect(adminPasswordMatches("admin124", "admin123")).toBe(false);
    expect(adminPasswordMatches("ADMIN123", "admin123")).toBe(false);
  });

  test("resisten terhadap panjang berbeda tanpa melempar error", () => {
    expect(adminPasswordMatches("short", "very-long-password")).toBe(false);
    expect(adminPasswordMatches("very-long-password", "short")).toBe(false);
    expect(adminPasswordMatches("", "admin123")).toBe(false);
    expect(adminPasswordMatches("admin123", "")).toBe(false);
  });
});

describe("adminCookieOptions", () => {
  test("menggunakan atribut keamanan standar dan maxAge 8 jam", () => {
    const opts = adminCookieOptions({} as Env);
    expect(ADMIN_COOKIE).toBe("admin_session");
    expect(opts.path).toBe("/");
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("Lax");
    expect(opts.maxAge).toBe(8 * 60 * 60);
  });
});
