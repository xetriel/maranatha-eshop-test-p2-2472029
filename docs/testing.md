# Panduan Testing — Maranatha

Dokumen ini menjelaskan peta test, cara menjalankan test, pola penulisan test baru, konvensi penamaan, kontrak error API, dan pemecahan masalah umum di repositori **Maranatha**.

---

## 1. Peta Test

### Test yang sudah ada di repositori

| File | Apa yang diuji | Jenis | Kebutuhan |
|---|---|---|---|
| `apps/api/tests/db.test.ts` | Skema DB, 8 produk hasil seed, idempotensi `resetToSeed()`, constraint unik `orders.code`, dan verifikasi password member demo | Integration | MySQL test (`:3308`), tanpa jaringan eksternal |
| `apps/api/tests/products.test.ts` | `GET /api/products` (hanya produk aktif), `GET /api/products/:id` (detail, 404 id tidak ada, 404 produk inaktif), dan `GET /health` | Integration | MySQL test (`:3308`), tanpa jaringan eksternal |
| `apps/api/tests/orders.test.ts` | `POST /api/orders` (hitung subtotal/ongkir/total di server, snapshot item, relasi `memberId`, validasi produk tidak ada/inaktif, cek stok `OUT_OF_STOCK`, strip field harga dari client) dan `GET /api/orders/:code` (publik, tanpa PII email/telepon, 404 kode asing) | Integration | MySQL test (`:3308`), tanpa jaringan eksternal |
| `apps/api/tests/member-auth.test.ts` | `POST /api/auth/register` (auto-login cookie, duplikat email `409 EMAIL_TAKEN`, password pendek `400`), `POST /api/auth/login` (berhasil/gagal), `GET /api/auth/me` (dengan/tanpa cookie), dan `POST /api/auth/logout` | Integration | MySQL test (`:3308`), tanpa jaringan eksternal |
| `apps/api/tests/admin-auth.test.ts` | `POST /api/admin/login` (password salah `401 WRONG_PASSWORD`, benar set cookie `HttpOnly` + `SameSite=Lax`), `GET /api/admin/me` (tanpa cookie, cookie valid, secret berbeda), dan `POST /api/admin/logout` | Integration | MySQL test (`:3308`), tanpa jaringan eksternal |
| `apps/api/tests/admin-orders.test.ts` | Guard auth seluruh endpoint admin order, `POST /api/admin/orders/:id/approve` (pending → paid, `paidAt` terisi, stok berkurang, double approve `409 INVALID_STATE`, stok kurang `409 OUT_OF_STOCK`, id asing `404`), `POST /api/admin/orders/:id/cancel` (pending → cancelled, cancel paid `409`), dan `GET /api/admin/orders` (filter status + field PII) | Integration | MySQL test (`:3308`), tanpa jaringan eksternal |
| `apps/api/tests/admin-products.test.ts` | Guard auth endpoint admin produk, CRUD produk (`POST`, `PATCH`, `GET` admin vs publik saat produk diarsipkan), dan `POST /api/admin/uploads/presign` (tolak MIME non-gambar `INVALID_CONTENT_TYPE`, validasi policy ukuran & format `publicUrl`) | Integration | MySQL test (`:3308`), tanpa jaringan eksternal (presign dibuat lokal via AWS SDK) |
| `scripts/smoke.sh` | Alur E2E cepat via `curl`: buat order → login admin → cari order `pending` → approve → verifikasi status `paid` | E2E (smoke) | MySQL dev (`:3306`) ter-seed, API (`:8787`) & Web (`:5173`) berjalan, HTTP lokal, `curl`, `python3` |

> `apps/api/tests/setup.ts` bukan file test, melainkan helper bersama (`setupTestDb`, `getTestPool`, `resetToSeed`, `teardownTestDb`) untuk semua integration test API.

### Lapisan test tambahan (target latihan di `TASK_FOR_YOU.md`)

Direktori berikut **belum berisi file test** pada kondisi awal repo dan menjadi konvensi saat menambahkan unit test serta E2E browser test:

| Lokasi | Apa yang diuji | Jenis | Kebutuhan |
|---|---|---|---|
| `apps/api/tests/unit/*.test.ts` | Fungsi murni & validasi: `order-code.ts`, `auth.ts`, `member-session.ts`, `s3.ts`, `env.ts`, skema `packages/shared` | Unit | Tidak butuh DB, tidak butuh jaringan |
| `apps/web/e2e/*.spec.ts` | Alur UI browser dengan Playwright: katalog SSR, keranjang (`localStorage`), checkout → `/order/:code`, approve admin, register/login/logout member | E2E (browser) | MySQL dev (`:3306`) ter-seed, API (`:8787`) & Web (`:5173`) berjalan, browser Playwright |

---

## 2. Cara Menjalankan Test

### Prasyarat

1. **Integration test API** membutuhkan database MySQL khusus test di port `3308`:
   ```bash
   docker compose up -d mysql-test
   ```
   Tunggu beberapa detik sampai container berstatus `healthy` (`docker compose ps`).

2. **E2E test (smoke & Playwright)** membutuhkan database dev + aplikasi berjalan:
   ```bash
   docker compose up -d mysql
   cp .env.example .env          # jika belum ada .env
   bun run db:migrate && bun run db:seed
   bun run dev                   # menjalankan api :8787 + web :5173
   ```

### Menjalankan per jenis

#### 1) Semua test API (unit + integration)

Selalu jalankan dari direktori `apps/api` (bukan `bun run test` di root):

```bash
cd apps/api && bun test
```

> **Penting:** `apps/api/src/db/migrate.ts` memuat folder migrasi dari path relatif `./drizzle`. Menjalankan `bun test` dari root repo akan gagal mencari `./drizzle`.

#### 2) Unit test saja (tanpa DB)

Jika folder `apps/api/tests/unit/` sudah ditambahkan, jalankan hanya unit test tanpa menyalakan Docker:

```bash
cd apps/api && bun test tests/unit
```

#### 3) Filter file atau nama test tertentu

```bash
# Satu file tertentu
cd apps/api && bun test tests/orders.test.ts

# Beberapa file sekaligus
cd apps/api && bun test tests/admin-auth.test.ts tests/admin-orders.test.ts

# Filter berdasarkan pola nama describe/test (-t)
cd apps/api && bun test -t "approve"
```

#### 4) E2E Smoke (`scripts/smoke.sh`)

Saat `bun run dev` aktif di terminal lain:

```bash
bash scripts/smoke.sh http://localhost:5173
```

Jika `ADMIN_PASSWORD` di `.env` bukan `admin123`, sertakan variabel env-nya:

```bash
ADMIN_PASSWORD=rahasia bash scripts/smoke.sh http://localhost:5173
```

#### 5) E2E Browser dengan Playwright (`apps/web`)

Setelah `playwright` dan `apps/web/playwright.config.ts` terpasang (lihat [TASK_FOR_YOU.md](../TASK_FOR_YOU.md)):

```bash
# Sekali saja: unduh binary browser Playwright
cd apps/web && bunx playwright install

# Jalankan semua E2E test (headless)
cd apps/web && bunx playwright test

# Filter satu file spec
cd apps/web && bunx playwright test e2e/checkout.spec.ts

# Mode interaktif / debugging UI
cd apps/web && bunx playwright test --ui
```

#### 6) Pengecekan tipe statis (typecheck)

```bash
# Typecheck frontend SvelteKit (satu-satunya script check bawaan repo)
bun run check --filter web

# Opsional: typecheck API dengan TypeScript
bunx tsc --noEmit -p apps/api
```

### Variabel environment yang relevan

| Variabel | Nilai default / contoh | Digunakan oleh | Catatan |
|---|---|---|---|
| `DATABASE_URL_TEST` | `mysql://root:root@localhost:3308/maranatha_test` | Tercantum di `.env.example` | Saat ini `apps/api/tests/setup.ts` masih men-hardcode `TEST_URL = "mysql://root:root@localhost:3308/maranatha_test"` (port `3308` sesuai `docker-compose.yml` service `mysql-test`). Jika ingin override via env, ubah `TEST_URL` di `setup.ts` menjadi `process.env.DATABASE_URL_TEST ?? "mysql://root:root@localhost:3308/maranatha_test"`. |
| `DATABASE_URL` | `mysql://root:root@localhost:3306/maranatha` | `apps/api/src/db/migrate.ts`, `seed.ts`, API dev | Di dalam integration test, `setupTestDb()` otomatis menimpa `process.env.DATABASE_URL = TEST_URL` agar migrasi & seed selalu menyasar DB test `:3308`. |
| `ADMIN_PASSWORD` | `admin123` | API dev & `scripts/smoke.sh` | Integration test **tidak** membaca `.env`; setiap file test membuat literal `env: Env` sendiri. |
| `API_INTERNAL_URL` | `http://localhost:8787` | SSR `apps/web` saat E2E | Dipakai `+page.server.ts` dan `hooks.server.ts` untuk memanggil API. |

---

## 3. Cara Menulis Test Baru

### A. Integration Test API (`apps/api/tests/*.test.ts`)

Pola baku di repo ini:

1. **In-process via `buildApp` + `app.request()`** — tidak perlu membuka port HTTP. Panggil `buildApp({ pool, env, uploads? })` lalu kirim request memakai `app.request(path, init)`.
2. **Siklus DB lewat `tests/setup.ts`**:
   - `beforeAll`: panggil `await setupTestDb()` lalu ambil pool via `getTestPool()`.
   - `afterAll`: panggil `await teardownTestDb()`.
   - `resetToSeed()`: panggil di awal test yang sensitif terhadap isi tabel (mis. jumlah produk tepat 8, stok awal, atau butuh `demoId` member demo). Hindari memanggilnya di setiap test jika tidak perlu agar suite tetap cepat.
3. **Literal `env: Env` sendiri** — jangan mengandalkan `.env` lokal atau mengimpor `src/index.ts`.
4. **Forging cookie auth** — daripada memanggil endpoint login berulang-ulang, buat header `cookie` langsung dengan helper yang sudah diekspor:
   - Admin: `` `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}` `` (dari `../src/lib/auth`)
   - Member: `` `${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, memberId)}` `` (dari `../src/lib/member-session`)

#### Contoh lengkap (`apps/api/tests/admin-auth.test.ts`)

```ts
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

describe("admin auth", () => {
  test("wrong password -> 401 without cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "wrong" }),
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("WRONG_PASSWORD");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  test("correct password -> 200 with HttpOnly SameSite cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "secret-admin" }),
    });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${ADMIN_COOKIE}=` + adminToken(env.adminSessionSecret));
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie).toContain("SameSite=Lax");
  });

  test("protected endpoint 401 without cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("UNAUTHORIZED");
  });

  test("protected endpoint 200 with valid cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me", {
      headers: { cookie: `${ADMIN_COOKIE}=${adminToken(env.adminSessionSecret)}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { role: string };
    expect(body.role).toBe("admin");
  });

  test("token from different secret -> 401", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/me", {
      headers: { cookie: `${ADMIN_COOKIE}=${adminToken("other-secret")}` },
    });
    expect(res.status).toBe(401);
  });

  test("logout clears the cookie", async () => {
    const app = buildApp({ pool, env });
    const res = await app.request("/api/admin/logout", { method: "POST" });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${ADMIN_COOKIE}=;`);
    expect(cookie.toLowerCase()).toContain("max-age=0");
  });
});
```

#### Contoh pemakaian `resetToSeed()` + forging token member

```ts
import { resetToSeed } from "./setup";
import { memberToken, MEMBER_COOKIE } from "../src/lib/member-session";

test("member session links order to member", async () => {
  const demoId = await resetToSeed(); // reset tabel + kembalikan id demo@maranatha.dev
  const app = buildApp({ pool, env });

  const res = await app.request("/api/auth/me", {
    headers: { cookie: `${MEMBER_COOKIE}=${memberToken(env.adminSessionSecret, demoId)}` },
  });
  expect(res.status).toBe(200);
});
```

---

### B. Unit Test API (`apps/api/tests/unit/*.test.ts`)

Unit test menguji modul murni secara terisolasi — **tidak boleh** memanggil `setupTestDb`, menyentuh MySQL, memanggil jaringan, atau mengimpor `src/index.ts`.

```ts
// apps/api/tests/unit/order-code.test.ts
import { describe, test, expect } from "bun:test";
import { generateOrderCode } from "../../src/lib/order-code";

describe("generateOrderCode", () => {
  test("format ORD- + 8 karakter tanpa I/O/0/1", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateOrderCode();
      expect(code).toMatch(/^ORD-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
    }
  });
});
```

---

### C. E2E Test Web dengan Playwright (`apps/web/e2e/*.spec.ts`)

> Catatan: `apps/web/playwright.config.ts` dan folder `apps/web/e2e/` belum ada di repo awal (merupakan bagian tugas 1c di `TASK_FOR_YOU.md`). Gunakan pola berikut saat membuatnya.

Prinsip utama:
- Uji dari sudut pandang pengguna (klik tombol, isi form, cek teks yang tampil, reload halaman) — jangan bergantung pada struktur internal Svelte atau class CSS Tailwind.
- Gunakan locator semantik (`getByRole`, `getByLabel`, `getByText`) dan assertion auto-waiting (`await expect(...).toBeVisible()`).
- Hindari `page.waitForTimeout(...)`.

#### Contoh konfigurasi (`apps/web/playwright.config.ts`)

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "bun run --cwd ../.. dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
  },
});
```

#### Contoh spec (`apps/web/e2e/checkout.spec.ts`)

```ts
import { test, expect } from "@playwright/test";

test("tambah produk ke keranjang dan simpan setelah reload", async ({ page }) => {
  await page.goto("/products");

  // Pastikan produk SSR tampil
  await expect(page.getByText("Kaos Katun Maranatha")).toBeVisible();

  // Buka detail produk lalu tambah ke keranjang
  await page.getByText("Kaos Katun Maranatha").click();
  await page.getByRole("button", { name: /tambah/i }).click();

  // Reload untuk memastikan cart tersimpan di localStorage
  await page.reload();
  await page.goto("/cart");
  await expect(page.getByText("Kaos Katun Maranatha")).toBeVisible();
});
```

---

## 4. Konvensi Penamaan & Struktur

```text
apps/api/tests/
├── setup.ts                  # Helper DB test (setupTestDb, resetToSeed, teardownTestDb)
├── db.test.ts                # Integration test skema & seed
├── products.test.ts          # Integration test endpoint publik produk & /health
├── orders.test.ts            # Integration test pembuatan & lookup order
├── member-auth.test.ts       # Integration test auth member
├── admin-auth.test.ts        # Integration test auth admin
├── admin-orders.test.ts      # Integration test manajemen order admin
├── admin-products.test.ts    # Integration test manajemen produk & upload presign
└── unit/                     # (Konvensi) Unit test murni tanpa DB/jaringan
    ├── order-code.test.ts
    ├── auth.test.ts
    └── ...

apps/web/
├── playwright.config.ts      # (Konvensi) Konfigurasi Playwright
└── e2e/                      # (Konvensi) E2E test browser
    ├── catalog.spec.ts
    ├── checkout.spec.ts
    └── admin-approve.spec.ts

scripts/
└── smoke.sh                  # E2E smoke test cepat via curl
```

Aturan penamaan:
- **`tests/unit/*.test.ts`** — unit test murni (satu file per modul sumber), dijalankan oleh `bun:test`.
- **`tests/*.test.ts`** — integration test API + MySQL `:3308` (satu file per domain route), dijalankan oleh `bun:test`.
- **`*.spec.ts`** — khusus E2E test Playwright di `apps/web/e2e/`, sehingga tidak tertukar dengan `*.test.ts` milik `bun:test`.

---

## 5. Kontrak Error API

Semua error API selalu mengembalikan JSON dengan bentuk:

```json
{ "error": "KODE_UPPERCASE" }
```

Satu-satunya pengecualian yang membawa field tambahan adalah `POST /api/orders` saat stok tidak cukup:

```json
{
  "error": "OUT_OF_STOCK",
  "items": [{ "productId": 1, "available": 10 }]
}
```

### Daftar lengkap kode error

| Kode Error | HTTP Status | Sumber / Endpoint | Penyebab |
|---|---|---|---|
| `VALIDATION` | `400` | `POST /api/orders`, `POST/PATCH /api/admin/products`, `POST /api/admin/uploads/presign`, `POST /api/auth/register`, `POST /api/auth/login` | Payload JSON tidak valid atau gagal validasi skema Zod |
| `PRODUCT_UNAVAILABLE` | `400` | `POST /api/orders` | Salah satu `productId` tidak ditemukan atau `isActive = false` |
| `INVALID_CONTENT_TYPE` | `400` | `POST /api/admin/uploads/presign` | `contentType` di luar whitelist (`image/jpeg`, `image/png`, `image/webp`) |
| `UNAUTHORIZED` | `401` | Semua `/api/admin/*` (kecuali login/logout), `GET /api/auth/me` | Cookie sesi tidak ada, tidak valid, atau tidak cocok |
| `WRONG_PASSWORD` | `401` | `POST /api/admin/login` | Password admin salah |
| `WRONG_CREDENTIALS` | `401` | `POST /api/auth/login` | Email member tidak terdaftar atau password salah |
| `NOT_FOUND` | `404` | `GET /api/products/:id`, `GET /api/orders/:code`, `GET/POST /api/admin/orders/:id/*`, `PATCH /api/admin/products/:id` | Resource tidak ditemukan (atau produk inaktif pada endpoint publik) |
| `EMAIL_TAKEN` | `409` | `POST /api/auth/register` | Email sudah terdaftar |
| `OUT_OF_STOCK` | `409` | `POST /api/orders` (dengan `items`), `POST /api/admin/orders/:id/approve` | Jumlah pesanan melebihi stok produk yang tersedia |
| `INVALID_STATE` | `409` | `POST /api/admin/orders/:id/approve`, `POST /api/admin/orders/:id/cancel` | Transisi status tidak sah (order bukan berstatus `pending`) |
| `INTERNAL` | `500` | `POST /api/orders` | Gagal menghasilkan kode order unik setelah 3 kali percobaan retry |

### Cara melakukan assertion error di test

Selalu assert **HTTP status** sekaligus **kode error persis** (bukan hanya memeriksa `status >= 400`):

```ts
expect(res.status).toBe(409);
const body = (await res.json()) as { error: string; items: { productId: number; available: number }[] };
expect(body.error).toBe("OUT_OF_STOCK");
expect(body.items).toEqual([{ productId: p.id, available: p.stock }]);
```

Untuk error tanpa field tambahan, bisa langsung assert bentuk objek penuh:

```ts
expect(res.status).toBe(401);
expect(await res.json()).toEqual({ error: "UNAUTHORIZED" });
```

---

## 6. Pemecahan Masalah Umum

### 1. `ER_ACCESS_DENIED_ERROR` atau `ECONNREFUSED` ke `localhost:3308`

**Gejala:** Test gagal di `beforeAll` (`setupTestDb`) dengan error koneksi atau akses MySQL ditolak.

**Penyebab & solusi:**
- Container `mysql-test` belum menyala atau baru saja start (belum selesai inisialisasi). Jalankan dan tunggu sampai `healthy`:
  ```bash
  docker compose up -d mysql-test
  docker compose ps
  ```
- Jika sebelumnya pernah mengubah password root di container lama, buat ulang container `mysql-test` (service ini tidak memakai named volume sehingga aman dibuat ulang):
  ```bash
  docker compose rm -sf mysql-test
  docker compose up -d mysql-test
  ```

### 2. Migrasi tidak ditemukan (`ENOENT: ... ./drizzle/meta/_journal.json`)

**Gejala:** Menjalankan `bun run test` dari root repositori gagal saat `runMigrations()`.

**Penyebab:** `apps/api/src/db/migrate.ts` memanggil Drizzle dengan `migrationsFolder: "./drizzle"` yang relatif terhadap direktori kerja saat ini (`cwd`).

**Solusi:** Jalankan test dari dalam `apps/api`:

```bash
cd apps/api && bun test
```

### 3. Port `3308` bentrok (`Bind for 0.0.0.0:3308 failed: port is already allocated`)

**Gejala:** `docker compose up -d mysql-test` gagal karena port `3308` sudah dipakai proses atau container lain.

**Solusi:**
- Cek container/proses yang memakai port `3308`:
  ```bash
  docker ps --filter "publish=3308"
  ```
- Hentikan container yang bentrok, **atau** ubah mapping port di `docker-compose.yml` (mis. `"3309:3306"`) dan sesuaikan `TEST_URL` di `apps/api/tests/setup.ts`.

### 4. Test flaky (lulus sendiri, tapi gagal saat dijalankan bersama file lain)

**Gejala:** Satu file test lulus jika dijalankan tunggal (`bun test tests/products.test.ts`), namun gagal saat semua file dijalankan bersamaan (`bun test`).

**Penyebab & solusi:**
- **State DB bocor antar test:** Semua file integration test berbagi satu database `maranatha_test` (`:3308`). Produk baru, produk yang diarsipkan (`is_active = 0`), atau stok yang berkurang dari file lain dapat memengaruhi assertion.
  - Panggil `await resetToSeed()` di awal test yang bergantung pada kondisi seed bersih (seperti pada `products.test.ts` dan `orders.test.ts`).
  - Gunakan nilai unik (`crypto.randomUUID()`) untuk email atau nama produk baru agar tidak bertabrakan.
  - Kembalikan perubahan manual di DB (mis. `UPDATE products SET is_active = 1`) bila tidak memanggil `resetToSeed()`.
- **Timing di Playwright (E2E):** Jangan gunakan `waitForTimeout`. Selalu pakai assertion auto-waiting seperti `await expect(page).toHaveURL(/\/order\/ORD-/)` atau `await expect(locator).toBeVisible()`.
