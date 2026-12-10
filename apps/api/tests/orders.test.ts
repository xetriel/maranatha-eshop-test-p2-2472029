import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { createPool } from "mysql2/promise";
import { setupTestDb, getTestPool, teardownTestDb, resetToSeed } from "./setup";
import { buildApp } from "../src/app";
import { adminToken, ADMIN_COOKIE } from "../src/lib/auth";
import { memberToken, MEMBER_COOKIE } from "../src/lib/member-session";
import type { Env } from "../src/env";

let pool: ReturnType<typeof getTestPool>;

beforeAll(async () => {
  await setupTestDb();
  pool = getTestPool();
});

afterAll(async () => {
  await teardownTestDb();
});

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

type ProductRow = RowDataPacket & { id: number; name: string; price: number; stock: number; is_active: number };

async function getProducts(): Promise<ProductRow[]> {
  const [rows] = await pool.query<ProductRow[]>(
    "SELECT id, name, price, stock, is_active FROM products ORDER BY id"
  );
  return rows;
}

const validCustomer = {
  customerName: "Budi Santoso",
  customerEmail: "budi@example.com",
  customerPhone: "081234567890",
  shippingAddress: "Jl. Melati No. 10, Bandung, Jawa Barat",
};

describe("POST /api/orders", () => {
  test("valid order -> 201, server-computed totals, item snapshots", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const a = products[0]!;
    const b = products[2]!;

    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [
          { productId: a.id, qty: 2 },
          { productId: b.id, qty: 1 },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { code: string };
    expect(body.code).toMatch(/^ORD-[A-Z0-9]{8}$/);

    // lookup
    const lookup = await app.request(`/api/orders/${body.code}`);
    expect(lookup.status).toBe(200);
    const order = (await lookup.json()) as {
      code: string;
      status: string;
      subtotal: number;
      shippingFee: number;
      total: number;
      items: { productName: string; unitPrice: number; qty: number; lineTotal: number }[];
      payment: { bankName: string; accountNumber: string; accountHolder: string };
      customerEmail?: string;
      customerPhone?: string;
    };
    const expectedSubtotal = a.price * 2 + b.price * 1;
    expect(order.subtotal).toBe(expectedSubtotal);
    expect(order.shippingFee).toBe(env.shippingFlatFee);
    expect(order.total).toBe(expectedSubtotal + env.shippingFlatFee);
    expect(order.status).toBe("pending");
    expect(order.items).toEqual([
      { productName: a.name, unitPrice: a.price, qty: 2, lineTotal: a.price * 2 },
      { productName: b.name, unitPrice: b.price, qty: 1, lineTotal: b.price * 1 },
    ]);
    expect(order.payment).toEqual({
      bankName: env.bankName,
      accountNumber: env.bankAccountNumber,
      accountHolder: env.bankAccountHolder,
    });
    // data sensitif tidak bocor di endpoint publik
    expect(order.customerEmail).toBeUndefined();
    expect(order.customerPhone).toBeUndefined();
  });

  test("member session links order to member", async () => {
    const demoId = await resetToSeed();
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, demoId)}`,
      },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      }),
    });
    expect(res.status).toBe(201);
    const [rows] = await pool.query<(RowDataPacket & { member_id: number | null })[]>(
      "SELECT member_id FROM orders ORDER BY id DESC LIMIT 1"
    );
    expect(rows[0]!.member_id).toBe(demoId);
  });

  test("unknown product -> 400 PRODUCT_UNAVAILABLE", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: 9999, qty: 1 }],
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("PRODUCT_UNAVAILABLE");
  });

  test("inactive product -> 400 PRODUCT_UNAVAILABLE", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const p = products[0]!;
    await pool.query("UPDATE products SET is_active = 0 WHERE id = ?", [p.id]);
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: p.id, qty: 1 }],
      }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("PRODUCT_UNAVAILABLE");
    await pool.query("UPDATE products SET is_active = 1 WHERE id = ?", [p.id]);
  });

  test("qty exceeds stock -> 409 OUT_OF_STOCK with available list", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const p = products[0]!;
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: p.id, qty: p.stock + 10 }],
      }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; items: { productId: number; available: number }[] };
    expect(body.error).toBe("OUT_OF_STOCK");
    expect(body.items).toEqual([{ productId: p.id, available: p.stock }]);
  });

  test("invalid body -> 400 VALIDATION (price fields stripped)", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        customerName: "",
        items: [{ productId: products[0]!.id, qty: 1, unitPrice: 1 }],
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("VALIDATION");
  });

  test("unknown code -> 404", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/orders/ORD-UNKNOWNX");
    expect(res.status).toBe(404);
  });

  test("guest order -> member_id tersimpan null", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      }),
    });
    expect(res.status).toBe(201);
    const { code } = (await res.json()) as { code: string };
    const [rows] = await pool.query<(RowDataPacket & { member_id: number | null })[]>(
      "SELECT member_id FROM orders WHERE code = ?",
      [code]
    );
    expect(rows[0]!.member_id).toBeNull();
  });

  test("order code collision (ER_DUP_ENTRY) -> retry dengan kode baru", async () => {
    const collidingCode = `ORD-DUP${crypto.randomUUID().replaceAll("-", "").slice(0, 5).toUpperCase()}`;
    const fallbackCode = `ORD-OK${crypto.randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase()}`;

    // insert manual kode duplikat untuk memicu ER_DUP_ENTRY pada percobaan pertama
    await pool.query(
      "INSERT INTO orders (code, customer_name, customer_email, customer_phone, shipping_address, subtotal, shipping_fee, total, status) VALUES (?, 'Existing', 'ex@x.co', '08123456', 'Jl Existing No 1', 1000, 15000, 16000, 'pending')",
      [collidingCode]
    );

    const sequence = [collidingCode, fallbackCode];
    let calls = 0;
    const app = buildApp({
      pool,
      env,
      generateCode: () => {
        const next = sequence[calls] ?? fallbackCode;
        calls++;
        return next;
      },
    });

    const products = await getProducts();
    const res = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      }),
    });
    expect(res.status).toBe(201);
    expect(calls).toBe(2);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe(fallbackCode);

    await pool.query("DELETE FROM orders WHERE code = ?", [collidingCode]);
  });

  test("edge: qty 99 diterima, qty 100 dan productId <= 0 -> 400 VALIDATION", async () => {
    const app = buildApp({ pool, env });
    const products = await getProducts();
    const p = products[0]!;
    const originalStock = p.stock;

    // naikkan stok sementara agar qty 99 lolos pengecekan stok
    await pool.query("UPDATE products SET stock = 120 WHERE id = ?", [p.id]);
    try {
      const ok99 = await app.request("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...validCustomer,
          items: [{ productId: p.id, qty: 99 }],
        }),
      });
      expect(ok99.status).toBe(201);

      const invalidPayloads = [
        { items: [{ productId: p.id, qty: 100 }] },
        { items: [{ productId: 0, qty: 1 }] },
        { items: [{ productId: -5, qty: 1 }] },
      ];
      for (const override of invalidPayloads) {
        const res = await app.request("/api/orders", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...validCustomer, ...override }),
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: "VALIDATION" });
      }
    } finally {
      await pool.query("UPDATE products SET stock = ? WHERE id = ?", [originalStock, p.id]);
    }
  });

  test("createdAt dan paidAt berformat ISO string di response publik", async () => {
    const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    const app = buildApp({ pool, env });
    const products = await getProducts();

    const createRes = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...validCustomer,
        items: [{ productId: products[0]!.id, qty: 1 }],
      }),
    });
    expect(createRes.status).toBe(201);
    const { code } = (await createRes.json()) as { code: string };

    // sebelum approve: createdAt ISO string, paidAt null
    const before = (await (await app.request(`/api/orders/${code}`)).json()) as {
      createdAt: string;
      paidAt: string | null;
    };
    expect(before.createdAt).toMatch(isoRegex);
    expect(Number.isNaN(Date.parse(before.createdAt))).toBe(false);
    expect(before.paidAt).toBeNull();

    // approve order via admin endpoint
    const [[row]] = await pool.query<(RowDataPacket & { id: number })[]>(
      "SELECT id FROM orders WHERE code = ?",
      [code]
    );
    const adminCookie = `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}`;
    const approveRes = await app.request(`/api/admin/orders/${row!.id}/approve`, {
      method: "POST",
      headers: { cookie: adminCookie },
    });
    expect(approveRes.status).toBe(200);

    // setelah approve: createdAt dan paidAt keduanya ISO string
    const after = (await (await app.request(`/api/orders/${code}`)).json()) as {
      createdAt: string;
      paidAt: string | null;
    };
    expect(after.createdAt).toMatch(isoRegex);
    expect(after.paidAt).not.toBeNull();
    expect(after.paidAt!).toMatch(isoRegex);
    expect(Number.isNaN(Date.parse(after.paidAt!))).toBe(false);
  });
});
