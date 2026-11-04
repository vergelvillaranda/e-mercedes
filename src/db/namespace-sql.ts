import "server-only";
import { sql } from "drizzle-orm";
import { applicationNamespace } from "./namespace";
export function applicationTable(name: string) {
  return sql`${sql.identifier(applicationNamespace)}.${sql.identifier(name)}`;
}
