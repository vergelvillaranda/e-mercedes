import "server-only";
import { requireUser } from "@/lib/auth/server";
import { getCdspActionDatabase } from "./action-runtime";
import { createCdspPersistenceService } from "./service";

export async function getCdspPageService() {
  const user = await requireUser();
  return createCdspPersistenceService({
    db: await getCdspActionDatabase(),
    getVerifiedUser: async () => user,
  });
}
