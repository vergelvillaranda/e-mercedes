import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { AccessError } from "@/lib/auth/policy";
import { assertProgramAccess } from "@/lib/auth/policy";
import { redirect } from "next/navigation";
import { protectedRoutes } from "@/lib/auth/routes";
import { dashboardContext } from "../../dashboard/fixtures";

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

/** Presentation fixture only: mocked session boundary, real program policy.
 * Never reachable in the application build; no provider/database is contacted. */
export async function requirePageAccess(href="/programs/tupad") {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only"||!Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress")))throw new AccessError("unavailable");
  const scope=(await cookies()).get("tupad-preview-scope")?.value??"full";
  if(scope==="anonymous")redirect(`/login?next=${encodeURIComponent(href)}`);
  const context=dashboardContext(scope==="full"?"SUPER_ADMIN":scope==="admin"?"ADMIN":scope==="encoder"?"ENCODER":scope==="viewer"?"VIEWER":"STAFF",scope==="unassigned"?[]:["TUPAD"]);
  context.permissions=scope==="readonly"||scope==="viewer"?["tupad.view"]:scope==="denied"?[]:["tupad.view","tupad.import","tupad.create","tupad.update"];
  if(scope==="disabled")Object.assign(context.profile,{accountStatus:"DISABLED"});
  const rule=protectedRoutes[href];
  if(!["full","readonly","unassigned","denied","disabled","manager","reviewer","reopener","staff","admin","encoder","viewer"].includes(scope)||!rule?.program)redirect("/access-denied");
  try{assertProgramAccess(context,rule.program,rule.permission);}catch{redirect("/access-denied");}
  return context;
}
