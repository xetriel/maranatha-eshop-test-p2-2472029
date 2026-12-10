import { describe, test, expect } from "bun:test";
import { Hono } from "hono";
import {
  MEMBER_COOKIE,
  memberIdFromCookie,
  memberToken,
} from "../../src/lib/member-session";
import type { Env } from "../../src/env";

const env = {
  adminSessionSecret: "unit-test-secret",
} as Env;

function createCheckApp(targetEnv: Env = env) {
  const app = new Hono();
  app.get("/check", (c) => {
    const id = memberIdFromCookie(c, targetEnv);
    return c.json({ id });
  });
  return app;
}

describe("memberToken", () => {
  test("konsisten untuk secret dan id yang sama", () => {
    const a = memberToken("secret-1", 7);
    const b = memberToken("secret-1", 7);
    expect(a).toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
  });

  test("berbeda untuk id atau secret yang berbeda", () => {
    expect(memberToken("secret-1", 1)).not.toBe(memberToken("secret-1", 2));
    expect(memberToken("secret-1", 1)).not.toBe(memberToken("secret-2", 1));
  });
});

describe("memberIdFromCookie", () => {
  test("mengembalikan id member yang benar untuk cookie valid", async () => {
    const app = createCheckApp();

    for (const expectedId of [1, 42, 500]) {
      const token = memberToken(env.adminSessionSecret, expectedId);
      const res = await app.request("/check", {
        headers: { cookie: `${MEMBER_COOKIE}=${token}` },
      });
      expect(await res.json()).toEqual({ id: expectedId });
    }
  });

  test("mengembalikan null jika cookie tidak ada", async () => {
    const app = createCheckApp();
    const res = await app.request("/check");
    expect(await res.json()).toEqual({ id: null });
  });

  test("mengembalikan null untuk cookie salah atau secret berbeda", async () => {
    const app = createCheckApp();

    const invalidCookies = [
      `${MEMBER_COOKIE}=token-palsu`,
      `${MEMBER_COOKIE}=${memberToken("other-secret", 1)}`,
      `${MEMBER_COOKIE}=`,
      `other_cookie=${memberToken(env.adminSessionSecret, 1)}`,
    ];

    for (const cookie of invalidCookies) {
      const res = await app.request("/check", { headers: { cookie } });
      expect(await res.json()).toEqual({ id: null });
    }
  });

  test("mengembalikan null untuk id di luar batas pencarian (> 10000)", async () => {
    const app = createCheckApp();
    const tokenOutOfRange = memberToken(env.adminSessionSecret, 10001);
    const res = await app.request("/check", {
      headers: { cookie: `${MEMBER_COOKIE}=${tokenOutOfRange}` },
    });
    expect(await res.json()).toEqual({ id: null });
  });
});
