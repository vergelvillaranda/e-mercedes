import postgres from "postgres";
import { loadDatabaseEnvironment } from "./db-cli";
import { readDatabaseEnvironment } from "../src/db/environment";

async function main() {
  loadDatabaseEnvironment();
  const configuration = readDatabaseEnvironment(
    {
      DATABASE_URL: process.env.TUPAD_READ_DATABASE_URL,
      DATABASE_SSL_CA: process.env.DATABASE_SSL_CA,
      NODE_ENV: process.env.NODE_ENV,
    },
    "runtime",
  );
  const sql = postgres(configuration.connectionUrl, {
    ssl: configuration.ssl,
    prepare: false,
    max: 1,
    connect_timeout: 10,
    onnotice() {},
  });
  try {
    const [result] = await sql`
    SELECT current_user AS login,
      (SELECT count(*) FROM app.tupad_records)::int AS records,
      (SELECT count(*) FROM app.tupad_people)::int AS people,
      (SELECT count(*) FROM app.tupad_batches)::int AS batches,
      has_table_privilege(current_user, 'app.tupad_batches', 'insert') AS can_insert,
      has_table_privilege(current_user, 'app.profiles', 'select') AS can_read_profiles
    `;
    console.log(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.log(`READER CHECK FAILED: ${message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[redacted-url]")}`);
    process.exitCode = 1;
  } finally {
    await sql.end({ timeout: 3 });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown error";
  console.log(`READER CHECK FAILED: ${message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[redacted-url]")}`);
  process.exitCode = 1;
});
