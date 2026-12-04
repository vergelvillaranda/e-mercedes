import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createCdspPersistenceService } from "../../src/features/cdsp/persistence/service";
import { CDSP_RUNTIME_COLUMNS } from "../../src/features/cdsp/persistence/privileges";
import { createCdspFixture, closeCdspFixture } from "./fixture";

function check(value: unknown): asserts value {
  assert.ok(value);
}

function success<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  assert.equal(result.ok, true, result.ok ? undefined : result.error);
  return result.data;
}

function denial(result: { ok: boolean; error?: string }, error = "denied") {
  assert.equal(result.ok, false);
  assert.equal(result.error, error);
}

async function main() {
  const fixture = await createCdspFixture(check);
  const { maintenance, runtimeA, runtimeB, runtime } = fixture;
  try {
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(drizzle(maintenance, { schema: foundation, logger: false }), {
      migrationsFolder: "drizzle",
      migrationsSchema: "drizzle",
      migrationsTable: "__drizzle_migrations",
    });

    const migration = readFileSync("src/features/cdsp/persistence/migrations/0000_cdsp_proposal.sql", "utf8")
      .replaceAll("epeso_cdsp_runtime", runtime);
    await maintenance.begin(tx => tx.unsafe(migration));

    const ownerDb = drizzle(maintenance, { schema: foundation, logger: false });
    await seedFoundation(ownerDb);
    const roleRows = await maintenance`SELECT id,key FROM app.roles`;
    const roleIds = Object.fromEntries(roleRows.map(row => [row.key, row.id]));
    const users = {
      admin: randomUUID(),
      staff: randomUUID(),
      viewer: randomUUID(),
      unassigned: randomUUID(),
    };
    for (const [key, id] of Object.entries(users)) {
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await ownerDb.insert(foundation.profiles).values({
        id,
        fullName: "Synthetic CDSP operator",
        username: `fixture_cdsp_${key}`,
        roleId: roleIds[key === "admin" ? "ADMIN" : key === "staff" ? "STAFF" : "VIEWER"],
        accountStatus: "ACTIVE",
      });
      if (key !== "unassigned") {
        await ownerDb.insert(foundation.userProgramAssignments).values({ userId: id, programKey: "CDSP" });
      }
    }

    const runtimeDb = drizzle(runtimeA, { schema: foundation, logger: false });
    const runtimeDbB = drizzle(runtimeB, { schema: foundation, logger: false });
    const service = (user: string, db = runtimeDb) => createCdspPersistenceService({
      db,
      getVerifiedUser: async () => ({ id: user }),
    });
    const input = (school = "Synthetic CDSP School") => ({
      submissionId: randomUUID(),
      values: { activityDate: "2026-02-11", school, participants: "Grade 10" },
    });

    const imported = await maintenance`SELECT record_number,activity_date::text AS activity_date,school,participants
      FROM app.cdsp_activities ORDER BY record_number`;
    assert.equal(imported.length, 10);
    assert.equal(imported[0].school, "San Roque National High School");
    assert.equal(imported[9].school, "Mercedes High School");

    const admin = service(users.admin);
    const created = success(await admin.createApplication(input()));
    assert.equal(created.version, 1);
    const listed = success(await admin.list({ page: 1, pageSize: 50, search: "Synthetic CDSP School" }));
    assert.equal(listed.total, 1);

    const updated = success(await admin.updateApplication({
      id: created.id,
      expectedVersion: 1,
      values: { activityDate: "2026-02-12", school: "Synthetic Updated School", participants: "" },
    }));
    assert.equal(updated.version, 2);
    denial(await admin.updateApplication({
      id: created.id,
      expectedVersion: 1,
      values: { activityDate: "2026-02-12", school: "Synthetic Stale Edit", participants: "" },
    }), "conflict");

    const archived = success(await admin.archive({ id: created.id, expectedVersion: 2 }));
    assert.equal(archived.version, 3);
    assert.equal(success(await admin.listTrash()).total, 1);
    const restored = success(await admin.restore({ id: created.id, expectedVersion: 3 }));
    assert.equal(restored.version, 4);

    const exports = success(await admin.exportRecords({ page: 1, pageSize: 50, search: "" }));
    assert.equal(exports.length, 11);
    assert.equal(exports[10].school, "Synthetic Updated School");

    denial(await service(users.viewer).createApplication(input()), "denied");
    denial(await service(users.unassigned).createApplication(input()), "denied");
    denial(await service(users.staff).exportRecords({ page: 1, pageSize: 50, search: "" }), "denied");

    const parallel = await Promise.all([
      service(users.admin).createApplication(input("Synthetic Concurrent School")),
      service(users.admin, runtimeDbB).createApplication(input("Synthetic Concurrent School")),
    ]);
    assert.equal(parallel.filter(result => result.ok).length, 2);
    const parallelNumbers = parallel.flatMap(result => result.ok ? [result.data] : []);
    assert.equal(new Set(parallelNumbers.map(row => row.id)).size, 2);
    assert.equal(new Set(parallelNumbers.map(row => row.version)).size, 1);

    const [deletePrivilege] = await maintenance`
      SELECT has_table_privilege(${runtime},'app.cdsp_activities','DELETE') AS allowed`;
    assert.equal(deletePrivilege.allowed, false);
    assert.deepEqual(CDSP_RUNTIME_COLUMNS.select, [
      "id", "record_number", "activity_date", "school", "participants", "version", "deleted_at",
    ]);
    process.stdout.write("Isolated CDSP migration, CRUD, archive/restore, exports, authorization, and least-privilege checks passed.\n");
  } finally {
    await closeCdspFixture();
  }
}

main().catch(error => {
  process.stderr.write(`Isolated CDSP integration failed: ${error instanceof Error ? error.message : "unknown failure"}\n`);
  process.exitCode = 1;
});
