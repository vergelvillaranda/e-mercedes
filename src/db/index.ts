import "server-only";
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from "./connection";

const globalDatabase = globalThis as typeof globalThis & {
  ePesoDatabase?: DatabaseConnection;
};
let productionConnection: DatabaseConnection | undefined;

// Lazily invoked by future repositories. Import/build never needs credentials.
// Node runtime only. Do not import from Client Components or Edge routes.
export function getDatabase() {
  if (process.env.NODE_ENV === "production") {
    productionConnection ??= createDatabaseConnection("runtime");
    return productionConnection.db;
  }
  globalDatabase.ePesoDatabase ??= createDatabaseConnection("runtime");
  return globalDatabase.ePesoDatabase.db;
}
export type { Database } from "./connection";
