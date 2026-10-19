import { redirect } from "next/navigation";
import { UsersWorkspace } from "@/features/users/users-workspace";
import { getSyntheticDirectory } from "@/features/users/service.server";
import { AccessError } from "@/lib/auth/policy";
import { usersFixtureContext } from "../../../../users/fixtures";
import "../dashboard-preview/fixture.css";
export const dynamic="force-dynamic";
/** Only this opt-in fixture supplies a mocked identity; production uses SSR. */
export default async function Page({searchParams}:{searchParams:Promise<{scope?:string}>}) {
  if(process.env.TUPAD_ACTION_FIXTURE!=="isolated-only")throw new Error("ISOLATED_USERS_OPT_IN_REQUIRED");
  let snapshot:ReturnType<typeof getSyntheticDirectory>;
  try{snapshot=getSyntheticDirectory(usersFixtureContext((await searchParams).scope??null));}
  catch(error){
    if(error instanceof AccessError&&error.reason==="unauthenticated")redirect("/login?next=%2Fadministration%2Fusers");
    redirect("/access-denied");
  }
  return <main className="p-4"><p>Compiled users fixture · mocked identity · no database</p>
    <p>Server egress guard: {Reflect.get(globalThis,Symbol.for("epeso.arta.fixture.egress"))?"enabled":"disabled"}</p><UsersWorkspace {...snapshot}/></main>;
}
