import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { envFromProcess } from "../../src/env";

const REQUIRED_KEYS = [
  "ADMIN_PASSWORD",
  "ADMIN_SESSION_SECRET",
  "BANK_NAME",
  "BANK_ACCOUNT_NUMBER",
  "BANK_ACCOUNT_HOLDER",
  "S3_BUCKET",
  "S3_PUBLIC_BASE_URL",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
] as const;

const ALL_MANAGED_KEYS = [
  ...REQUIRED_KEYS,
  "SHIPPING_FLAT_FEE",
  "S3_REGION",
  "S3_ENDPOINT",
] as const;

const COMPLETE_ENV: Record<(typeof ALL_MANAGED_KEYS)[number], string> = {
  ADMIN_PASSWORD: "secret-password",
  ADMIN_SESSION_SECRET: "session-secret-xyz",
  SHIPPING_FLAT_FEE: "15000",
  BANK_NAME: "BCA",
  BANK_ACCOUNT_NUMBER: "1234567890",
  BANK_ACCOUNT_HOLDER: "PT Maranatha",
  S3_BUCKET: "maranatha",
  S3_REGION: "ap-southeast-1",
  S3_ENDPOINT: "http://localhost:9000",
  S3_PUBLIC_BASE_URL: "http://localhost:9000/maranatha",
  S3_ACCESS_KEY_ID: "minioadmin",
  S3_SECRET_ACCESS_KEY: "miniosecret",
};

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of ALL_MANAGED_KEYS) {
    savedEnv[key] = process.env[key];
    process.env[key] = COMPLETE_ENV[key];
  }
});

afterEach(() => {
  for (const key of ALL_MANAGED_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe("envFromProcess", () => {
  test("mengembalikan objek Env valid saat seluruh variabel lengkap", () => {
    const env = envFromProcess();
    expect(env).toEqual({
      adminPassword: "secret-password",
      adminSessionSecret: "session-secret-xyz",
      shippingFlatFee: 15000,
      bankName: "BCA",
      bankAccountNumber: "1234567890",
      bankAccountHolder: "PT Maranatha",
      s3Bucket: "maranatha",
      s3Region: "ap-southeast-1",
      s3Endpoint: "http://localhost:9000",
      s3PublicBaseUrl: "http://localhost:9000/maranatha",
      awsAccessKeyId: "minioadmin",
      awsSecretAccessKey: "miniosecret",
    });
  });

  test("menggunakan nilai default untuk variabel opsional yang tidak diset", () => {
    delete process.env.SHIPPING_FLAT_FEE;
    delete process.env.S3_REGION;
    delete process.env.S3_ENDPOINT;

    const env = envFromProcess();
    expect(env.shippingFlatFee).toBe(0);
    expect(env.s3Region).toBe("us-east-1");
    expect(env.s3Endpoint).toBeUndefined();
  });

  for (const missingKey of REQUIRED_KEYS) {
    test(`melempar 'env ${missingKey} is required' jika ${missingKey} hilang`, () => {
      delete process.env[missingKey];
      expect(() => envFromProcess()).toThrow(`env ${missingKey} is required`);
    });
  }
});
