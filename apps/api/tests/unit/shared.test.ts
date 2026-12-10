import { describe, test, expect } from "bun:test";
import { createOrderSchema } from "shared";

const validInput = {
  customerName: "Budi Santoso",
  customerEmail: "budi@maranatha.dev",
  customerPhone: "081234567890",
  shippingAddress: "Jl. Surya Sumantri No. 65, Bandung",
  items: [{ productId: 1, qty: 2 }],
};

describe("createOrderSchema", () => {
  test("menerima payload valid termasuk batas qty 1 dan 99 serta alamat 10 karakter", () => {
    const parsed = createOrderSchema.safeParse({
      ...validInput,
      shippingAddress: "1234567890",
      items: [
        { productId: 1, qty: 1 },
        { productId: 2, qty: 99 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  test("menolak email tidak valid", () => {
    for (const customerEmail of ["bukan-email", "a@", "@domain.com", ""]) {
      const parsed = createOrderSchema.safeParse({ ...validInput, customerEmail });
      expect(parsed.success).toBe(false);
    }
  });

  test("menolak qty > 99, qty < 1, atau qty bukan bilangan bulat", () => {
    for (const qty of [100, 999, 0, -1, 1.5]) {
      const parsed = createOrderSchema.safeParse({
        ...validInput,
        items: [{ productId: 1, qty }],
      });
      expect(parsed.success).toBe(false);
    }
  });

  test("menolak shippingAddress kurang dari 10 karakter", () => {
    const parsed = createOrderSchema.safeParse({
      ...validInput,
      shippingAddress: "Jl. A 123", // 9 karakter
    });
    expect(parsed.success).toBe(false);
  });

  test("menolak items kosong atau productId tidak positif", () => {
    expect(createOrderSchema.safeParse({ ...validInput, items: [] }).success).toBe(false);
    expect(
      createOrderSchema.safeParse({ ...validInput, items: [{ productId: 0, qty: 1 }] }).success
    ).toBe(false);
    expect(
      createOrderSchema.safeParse({ ...validInput, items: [{ productId: -5, qty: 1 }] }).success
    ).toBe(false);
  });

  test("menghapus (strip) field harga dan total yang disisipkan dari client", () => {
    const parsed = createOrderSchema.safeParse({
      ...validInput,
      subtotal: 1,
      shippingFee: 0,
      total: 1,
      items: [{ productId: 1, qty: 2, unitPrice: 1, price: 1, lineTotal: 2 }],
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data).toEqual(validInput);
    expect("subtotal" in parsed.data).toBe(false);
    expect("shippingFee" in parsed.data).toBe(false);
    expect("total" in parsed.data).toBe(false);
    expect("unitPrice" in parsed.data.items[0]!).toBe(false);
    expect("price" in parsed.data.items[0]!).toBe(false);
    expect("lineTotal" in parsed.data.items[0]!).toBe(false);
  });
});
