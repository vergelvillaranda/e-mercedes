import "server-only";
import { requirePageAccess } from "@/lib/auth/server";
import { getSpesActionDatabase } from "./action-runtime";
import { createSpesPersistenceService } from "./service";
import { listSchema } from "./validation";
import { getSpesDemoCapabilities } from "../demo-capabilities";

export async function loadSpesDirectory(directory: "Applicants" | "Beneficiaries", params: Record<string,string|string[]|undefined>) {
  const context=await requirePageAccess(`/programs/spes/${directory.toLowerCase()}`);
  const value=(key:string)=>typeof params[key]==="string"?params[key] as string:undefined;
  const query=listSchema.parse({directory,search:value("search"),applicationStatus:value("applicationStatus")||undefined,
    year:value("year")?Number(value("year")):undefined,sort:value("sort"),direction:value("direction"),page:value("page")?Number(value("page")):undefined,pageSize:20});
  const db=await getSpesActionDatabase();
  const result=await createSpesPersistenceService({db,getVerifiedUser:async()=>context.user}).list(query);
  if(!result.ok)throw new Error("SPES database records are unavailable.");
  return {directory,query,...result.data,capabilities:getSpesDemoCapabilities(context)};
}
export type SpesDirectoryPage=Awaited<ReturnType<typeof loadSpesDirectory>>;
