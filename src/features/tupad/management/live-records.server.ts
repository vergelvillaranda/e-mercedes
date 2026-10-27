import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import { readDatabaseEnvironment } from "@/db/environment";
import * as foundation from "@/db/schema";
import { createTupadReadRepository } from "./read-repository";
import { TupadPersistenceError } from "../persistence/errors";
import type { ManagedRecord } from "./model";

type HostedTupadListRow = {
  id: string; tupadId: string | null; fullName: string | null; firstName: string | null; middleName: string | null; lastName: string | null; extensionName: string | null; barangay: string | null; municipality: string | null;
  year: number; batchId: string; batchLabel: string; category: "Beneficiaries" | "Applicants";
  applicationDecision: "Pending Review" | "Approved" | "Not Approved" | null; workflowStatus: "Pending" | "Approved" | "Released" | "Completed" | null;
  participationKind: "MANUAL_ENTRY" | "PAYROLL_WORKSHEET" | "DIDNT_WORK" | "HISTORICAL_REGISTRY";
  daysWorked: number | null; validationDisposition: "valid" | "warning"; version: number;
};

async function readHostedTupadDirectory(directory: "Beneficiaries" | "Applicants") {
  const configuration = readDatabaseEnvironment({
    DATABASE_URL: process.env.TUPAD_READ_DATABASE_URL,
    DATABASE_SSL_CA: process.env.DATABASE_SSL_CA,
    NODE_ENV: process.env.NODE_ENV,
  }, "runtime");
  const client = postgres(configuration.connectionUrl, { ssl: configuration.ssl, prepare: false, max: 1, connect_timeout: 10, idle_timeout: 15, onnotice() {} });
  try {
    const database = drizzle(client, { schema: foundation, logger: false });
    return await database.transaction(async tx => {
      const [identity] = await tx.execute(sql`SELECT current_database() AS database, current_user AS role, current_setting('transaction_read_only') AS read_only`);
      if (identity?.database !== "postgres" || identity.role !== "epeso_tupad_reader" || identity.read_only !== "on") throw new TupadPersistenceError("unavailable");
      const repository = createTupadReadRepository(tx);
      return await repository.listAll(directory) as HostedTupadListRow[];
    }, { accessMode: "read only", isolationLevel: "repeatable read" });
  } finally {
    await client.end({ timeout: 3 });
  }
}

function text(value: string | number | null | undefined) {
  return value == null ? "" : String(value);
}

export function managedRecordFromHostedRow(row: HostedTupadListRow): ManagedRecord {
  return {
    id: row.id,
    personId: row.id,
    submissionId: undefined,
    category: row.category,
    year: row.year,
    batchId: row.batchId,
    values: {
      tupadId: text(row.tupadId), firstName: text(row.firstName), middleName: text(row.middleName), lastName: text(row.lastName), extensionName: text(row.extensionName),
      sex: "", birthdate: "", contact: "", street: "", barangay: text(row.barangay), municipality: text(row.municipality), province: "",
      batchPeriod: text(row.batchLabel), status: text(row.workflowStatus), daysWorked: text(row.daysWorked), dailyWage: "", totalAmount: "",
    },
    duplicateReview: true,
    workflowStatus: row.workflowStatus,
    paymentStatus: null,
    registrationState: null,
    participationKind: row.participationKind,
    version: row.version,
    duplicateWarning: row.validationDisposition === "warning",
    applicationDecision: row.applicationDecision,
    decisionHistory: [],
    sourceFile: "Imported workbook",
    sourceSheet: row.participationKind === "DIDNT_WORK" ? "DIDNT WORK" : "PAYROLL / historical",
  };
}

export async function loadHostedTupadRecords(directory: "Beneficiaries" | "Applicants") {
  const rows = await readHostedTupadDirectory(directory);
  return rows.map(managedRecordFromHostedRow);
}
