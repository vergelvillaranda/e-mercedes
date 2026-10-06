import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDatabaseConnection } from "../src/db/connection";
import { loadDatabaseEnvironment, reportDatabaseFailure } from "./db-cli";

async function main() {
  loadDatabaseEnvironment();
  const { client, db } = createDatabaseConnection("administration");
  try {
    // One deploy operator at a time. Do NOT run migrations at application boot.
    await migrate(db, {
      migrationsFolder: "./drizzle",
      migrationsSchema: "drizzle",
      migrationsTable: "__drizzle_migrations",
    });
    console.info("Database migrations applied successfully.");
  } finally {
    await client.end({ timeout: 5 });
  }
}
main().catch((error: unknown) => reportDatabaseFailure(error, "Migration"));
