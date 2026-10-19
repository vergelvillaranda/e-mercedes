import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { AccessError } from "@/lib/auth/policy";

/** Synthetic identity stub ONLY in this explicitly opted-in test build.
 * This is not credential/session/provider verification. Production uses the
 * unchanged requireUser/Supabase getUser. Role/ACTIVE/program checks stay real SQL.
 */
export async function requireUser() {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new AccessError("unavailable");
  const id=(await cookies()).get("tp-fixture-user")?.value;
  if(!z.uuid().safeParse(id).success)throw new AccessError("unauthenticated");
  return {id:id!};
}
