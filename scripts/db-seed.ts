import { createDatabaseConnection } from "../src/db/connection";
import { seedFoundation } from "../src/db/seed";
import { loadDatabaseEnvironment, reportDatabaseFailure } from "./db-cli";

async function main() {
  loadDatabaseEnvironment();
  const { client, db } = createDatabaseConnection("administration");
  try {
    const result = await seedFoundation(db);
    console.info(
      `Foundation seed complete: ${result.rolesCreated} roles and ${result.grantsCreated} grants added. Existing role grants preserved.`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}
main().catch((error: unknown) => reportDatabaseFailure(error, "Seed"));
