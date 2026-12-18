import "server-only";
import { and, asc, desc, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { cdspParticipants, cdspSchools } from "@/db/schema";
import type { CdspTransaction } from "./repository";
import type {
  cdspParticipantActionSchema,
  cdspSchoolIdSchema,
  createCdspSchoolSchema,
  listCdspParticipantsSchema,
} from "./participant-validation";

const participantSummary = {
  id: cdspParticipants.id,
  schoolId: cdspParticipants.schoolId,
  surname: cdspParticipants.surname,
  firstName: cdspParticipants.firstName,
  middleName: cdspParticipants.middleName,
  suffix: cdspParticipants.suffix,
  sex: cdspParticipants.sex,
  cellphone: cdspParticipants.cellphone,
  landline: cdspParticipants.landline,
  barangay: cdspParticipants.barangay,
  createdAt: cdspParticipants.createdAt,
  version: cdspParticipants.version,
};

export type CdspSchoolSummary = {
  id: string;
  name: string;
  createdAt: Date;
};

export type CdspParticipantSummary = {
  id: string;
  schoolId: string;
  surname: string;
  firstName: string;
  middleName: string | null;
  suffix: string | null;
  sex: string;
  cellphone: string | null;
  landline: string | null;
  barangay: string | null;
  createdAt: Date;
  version: number;
};

export type CdspDeletedParticipantSummary = CdspParticipantSummary & {
  deletedAt: Date | null;
};

export function createCdspParticipantRepository(tx: CdspTransaction) {
  return {
    async listSchools() {
      return tx
        .select({
          id: cdspSchools.id,
          name: cdspSchools.name,
          createdAt: cdspSchools.createdAt,
        })
        .from(cdspSchools)
        .orderBy(asc(cdspSchools.name), asc(cdspSchools.id));
    },
    async getSchool(id: z.infer<typeof cdspSchoolIdSchema>) {
      const [school] = await tx
        .select({
          id: cdspSchools.id,
          name: cdspSchools.name,
          createdAt: cdspSchools.createdAt,
        })
        .from(cdspSchools)
        .where(eq(cdspSchools.id, id))
        .limit(1);
      return school ?? null;
    },
    async insertSchool(input: z.infer<typeof createCdspSchoolSchema>) {
      const [school] = await tx
        .insert(cdspSchools)
        .values({ name: input.name })
        .returning({
          id: cdspSchools.id,
          name: cdspSchools.name,
          createdAt: cdspSchools.createdAt,
        });
      return school;
    },
    async listParticipants(input: z.infer<typeof listCdspParticipantsSchema>) {
      const nameTerms = input.search
        .split(/\s+/)
        .filter(Boolean)
        .map((term) => `%${term.replace(/[\\%_]/g, "\\$&")}%`);
      const where = and(
        eq(cdspParticipants.schoolId, input.schoolId),
        isNull(cdspParticipants.deletedAt),
        ...nameTerms.map((term) =>
          or(
            ilike(cdspParticipants.surname, term),
            ilike(cdspParticipants.firstName, term),
            ilike(cdspParticipants.middleName, term),
            ilike(cdspParticipants.suffix, term),
          ),
        ),
      );
      const rows = await tx
        .select(participantSummary)
        .from(cdspParticipants)
        .where(where)
        .orderBy(asc(cdspParticipants.surname), asc(cdspParticipants.firstName), asc(cdspParticipants.id))
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize);
      const [count] = await tx
        .select({ total: sql<number>`count(*)::integer` })
        .from(cdspParticipants)
        .where(where);
      return { rows, total: count.total, page: input.page, pageSize: input.pageSize };
    },
    async getParticipant(id: string, schoolId: string) {
      const [participant] = await tx
        .select()
        .from(cdspParticipants)
        .where(
          and(
            eq(cdspParticipants.id, id),
            eq(cdspParticipants.schoolId, schoolId),
            isNull(cdspParticipants.deletedAt),
          ),
        )
        .limit(1);
      return participant ?? null;
    },
    async insertParticipant(values: typeof cdspParticipants.$inferInsert) {
      const [participant] = await tx
        .insert(cdspParticipants)
        .values(values)
        .returning({
          id: cdspParticipants.id,
          schoolId: cdspParticipants.schoolId,
          version: cdspParticipants.version,
        });
      return participant;
    },
    async updateParticipant(
      id: string,
      schoolId: string,
      version: number,
      values: Partial<typeof cdspParticipants.$inferInsert>,
    ) {
      const [participant] = await tx
        .update(cdspParticipants)
        .set(values)
        .where(
          and(
            eq(cdspParticipants.id, id),
            eq(cdspParticipants.schoolId, schoolId),
            eq(cdspParticipants.version, version),
            isNull(cdspParticipants.deletedAt),
          ),
        )
        .returning({
          id: cdspParticipants.id,
          schoolId: cdspParticipants.schoolId,
          version: cdspParticipants.version,
        });
      return participant ?? null;
    },
    async archiveParticipant(
      input: z.infer<typeof cdspParticipantActionSchema>,
      actor: string,
    ) {
      const [participant] = await tx
        .update(cdspParticipants)
        .set({ deletedAt: new Date(), deletedBy: actor, updatedBy: actor })
        .where(
          and(
            eq(cdspParticipants.id, input.id),
            eq(cdspParticipants.schoolId, input.schoolId),
            eq(cdspParticipants.version, input.expectedVersion),
            isNull(cdspParticipants.deletedAt),
          ),
        )
        .returning({
          id: cdspParticipants.id,
          schoolId: cdspParticipants.schoolId,
          version: cdspParticipants.version,
        });
      return participant ?? null;
    },
    async restoreParticipant(
      input: z.infer<typeof cdspParticipantActionSchema>,
      actor: string,
    ) {
      const [participant] = await tx
        .update(cdspParticipants)
        .set({ deletedAt: null, deletedBy: null, updatedBy: actor })
        .where(
          and(
            eq(cdspParticipants.id, input.id),
            eq(cdspParticipants.schoolId, input.schoolId),
            eq(cdspParticipants.version, input.expectedVersion),
            isNotNull(cdspParticipants.deletedAt),
          ),
        )
        .returning({
          id: cdspParticipants.id,
          schoolId: cdspParticipants.schoolId,
          version: cdspParticipants.version,
        });
      return participant ?? null;
    },
    async listDeletedParticipants(schoolId: string) {
      return tx
        .select({
          ...participantSummary,
          deletedAt: cdspParticipants.deletedAt,
        })
        .from(cdspParticipants)
        .where(
          and(
            eq(cdspParticipants.schoolId, schoolId),
            isNotNull(cdspParticipants.deletedAt),
          ),
        )
        .orderBy(desc(cdspParticipants.deletedAt), asc(cdspParticipants.surname))
        .limit(50);
    },
  };
}
