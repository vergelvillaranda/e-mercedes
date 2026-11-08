import "server-only";
import { createHash } from "node:crypto";
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from "./connection";

const globalDatabase = globalThis as typeof globalThis & {
  ePesoDatabase?: DatabaseConnection;
  ePesoDatabaseKey?: string;
};
let productionConnection: DatabaseConnection | undefined;

// Lazily invoked by future repositories. Import/build never needs credentials.
// Node runtime only. Do not import from Client Components or Edge routes.
export function getDatabase() {
  if (process.env.NODE_ENV === "production") {
    productionConnection ??= createDatabaseConnection("runtime");
    return productionConnection.db;
  }
  const key=createHash("sha256").update([process.env.DATABASE_URL,process.env.DATABASE_SSL_CA,process.env.APP_DATABASE_SCHEMA??"app"].join("\n")).digest("hex");
  if(globalDatabase.ePesoDatabase&&globalDatabase.ePesoDatabaseKey!==key){
    void globalDatabase.ePesoDatabase.client.end({timeout:5}).catch(()=>{});
    globalDatabase.ePesoDatabase=undefined;
  }
  globalDatabase.ePesoDatabase ??= createDatabaseConnection("runtime");
  globalDatabase.ePesoDatabaseKey=key;
  return globalDatabase.ePesoDatabase.db;
}
export type { Database } from "./connection";
