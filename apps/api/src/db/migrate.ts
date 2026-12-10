import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createPool } from "mysql2/promise";
import * as schema from "./schema";

export async function runMigrations() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const pool = createPool({ uri: url, allowPublicKeyRetrieval: true });
  try {
    await migrate(drizzle(pool, { schema, mode: "default" }), {
      migrationsFolder: "./drizzle",
    });
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  runMigrations()
    .then(() => {
      console.log("migrations done");
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
