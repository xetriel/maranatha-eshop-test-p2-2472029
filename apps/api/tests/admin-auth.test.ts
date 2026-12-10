import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { setupTestDb, getTestPool, teardownTestDb } from "./setup";
import { buildApp } from "../src/app";
import { adminToken, ADMIN_COOKIE } from "../src/lib/auth";
import type { Env } from "../src/env";

let pool: ReturnType<typeof getTestPool>;

beforeAll(async () => {
  await setupTestDb();
  pool = getTestPool();
});

afterAll(async () => {
  await teardownTestDb();
});

// Literal Env berarti test tidak bergantung pada file .env lokal
const env: Env = {
  adminPassword: "secret-admin",
  adminSessionSecret: "test-secret",
  shippingFlatFee: 15000,
  bankName: "BCA",
  bankAccountNumber: "1234567890",
  bankAccountHolder: "PT Test",
  s3Bucket: "maranatha",
  s3Region: "us-east-1",
  s3PublicBaseUrl: "http://localhost:9000/maranatha",
  awsAccessKeyId: "test",
  awsSecretAccessKey: "test",
};

// Forging cookie admin valid tanpa round-trip login
const validAdminCookie = `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}`;

describe("POST /api/admin/login", () => {
  test("password benar -> 200 { ok: true } + cookie HttpOnly SameSite=Lax 8 jam", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "secret-admin" }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(validAdminCookie);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=28800");
  });

  test("password salah -> 401 WRONG_PASSWORD tanpa set-cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "wrong-password" }),
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "WRONG_PASSWORD" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  test("body kosong / JSON tidak valid / password bukan string -> 401 WRONG_PASSWORD", async () => {
    const app = buildApp({ pool, env });

    const invalidRequests = [
      app.request("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{invalid-json",
      }),
      app.request("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      app.request("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: 12345 }),
      }),
    ];

    for (const req of invalidRequests) {
      const res = await req;
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "WRONG_PASSWORD" });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });
});

describe("GET /api/admin/me", () => {
  test("tanpa cookie -> 401 UNAUTHORIZED", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me");

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
  });

  test("dengan cookie admin valid -> 200 { role: 'admin' }", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me", {
      headers: { cookie: validAdminCookie },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ role: "admin" });
  });

  test("token ditandatangani dengan secret berbeda -> 401 UNAUTHORIZED", async () => {
    const app = buildApp({ pool, env });
    const forgedWrongSecret = `${ADMIN_COOKIE}=${adminToken("other-secret")}`;
    const res = await app.request("/api/admin/me", {
      headers: { cookie: forgedWrongSecret },
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
  });

  test("cookie kosong atau nilai sembarang -> 401 UNAUTHORIZED", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me", {
      headers: { cookie: `${ADMIN_COOKIE}=token-asal` },
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
  });
});

describe("POST /api/admin/logout", () => {
  test("menghapus cookie admin -> 200 { ok: true } dengan Max-Age=0", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/logout", {
      method: "POST",
      headers: { cookie: validAdminCookie },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${ADMIN_COOKIE}=;`);
    expect(setCookie).toContain("Path=/");
    expect(setCookie.toLowerCase()).toContain("max-age=0");
  });
});