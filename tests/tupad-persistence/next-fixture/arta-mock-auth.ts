import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { AccessError } from "@/lib/auth/policy";

/** Test identity cookie ONLY. No genuine provider or Supabase session claim. */
export async function requireUser() {
  if (process.env.ARTA_ACTION_FIXTURE !== "isolated-only" || !Reflect.get(globalThis, Symbol.for("epeso.arta.fixture.egress"))) throw new AccessError("unavailable");
  const id = (await cookies()).get("ar-fixture-user")?.value;
  if (!z.uuid().safeParse(id).success) throw new AccessError("unauthenticated");
  return { id: id! };
}
