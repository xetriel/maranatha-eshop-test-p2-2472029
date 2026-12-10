import { describe, test, expect } from "bun:test";
import { createS3Presigner } from "../../src/lib/s3";
import type { Env } from "../../src/env";

const baseEnv: Env = {
  adminPassword: "secret",
  adminSessionSecret: "secret",
  shippingFlatFee: 15000,
  bankName: "BCA",
  bankAccountNumber: "1234567890",
  bankAccountHolder: "PT Test",
  s3Bucket: "maranatha",
  s3Region: "us-east-1",
  s3Endpoint: "http://localhost:9000",
  s3PublicBaseUrl: "http://localhost:9000/maranatha",
  awsAccessKeyId: "minioadmin",
  awsSecretAccessKey: "minioadmin",
};

describe("createS3Presigner", () => {
  test("menolak content-type non-gambar dengan INVALID_CONTENT_TYPE", async () => {
    const presigner = createS3Presigner(baseEnv);

    const rejectedTypes = [
      "text/html",
      "application/pdf",
      "application/javascript",
      "image/svg+xml",
      "image/gif",
      "",
    ];

    for (const contentType of rejectedTypes) {
      await expect(
        presigner.createPresignedUpload({ filename: "file.bin", contentType })
      ).rejects.toThrow("INVALID_CONTENT_TYPE");
    }
  });

  test("menerima jpeg/png/webp dan menghasilkan key berbentuk products/<uuid>-<nama>", async () => {
    const presigner = createS3Presigner(baseEnv);
    const keyPattern = /^products\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-kaos\.webp$/;

    const result = await presigner.createPresignedUpload({
      filename: "kaos.webp",
      contentType: "image/webp",
    });

    expect(result.uploadUrl).toBe("http://localhost:9000/maranatha");
    expect(result.fields.key).toMatch(keyPattern);
    expect(result.fields["Content-Type"]).toBe("image/webp");
    expect(result.publicUrl).toBe(`${baseEnv.s3PublicBaseUrl}/${result.fields.key}`);

    const decodedPolicy = JSON.parse(
      Buffer.from(result.fields.Policy ?? "", "base64").toString("utf-8")
    ) as { conditions: unknown[] };
    expect(decodedPolicy.conditions).toContainEqual([
      "content-length-range",
      1,
      5 * 1024 * 1024,
    ]);
  });

  test("menerima image/jpeg dan image/png tanpa s3Endpoint (mode AWS S3 standar)", async () => {
    const awsEnv: Env = {
      ...baseEnv,
      s3Endpoint: undefined,
      s3PublicBaseUrl: "https://cdn.maranatha.dev",
    };
    const presigner = createS3Presigner(awsEnv);

    for (const [filename, contentType] of [
      ["foto.jpg", "image/jpeg"],
      ["logo.png", "image/png"],
    ] as const) {
      const result = await presigner.createPresignedUpload({ filename, contentType });
      expect(result.uploadUrl).toContain("amazonaws.com");
      expect(result.publicUrl).toMatch(
        new RegExp(`^https://cdn\\.maranatha\\.dev/products/[0-9a-f-]{36}-${filename.replace(".", "\\.")}$`)
      );
    }
  });
});
