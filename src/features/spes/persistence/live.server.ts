import "server-only";
import { requirePageAccess } from "@/lib/auth/server";
import { withSpesRead } from "./insights.server";
import { createSpesRepository } from "./repository";
import { listSchema } from "./validation";
import { getSpesDemoCapabilities } from "../demo-capabilities";

export async function loadSpesDirectory(directory: "Applicants" | "Beneficiaries", params: Record<string,string|string[]|undefined>) {
  const context=await requirePageAccess(`/programs/spes/${directory.toLowerCase()}`);
  const value=(key:string)=>typeof params[key]==="string"?params[key] as string:undefined;
  const query=listSchema.parse({directory,search:value("search"),applicationStatus:value("applicationStatus")||undefined,
    year:value("year")?Number(value("year")):undefined,sort:value("sort"),direction:value("direction"),page:value("page")?Number(value("page")):undefined,pageSize:20});
  // Read-only directory uses this request's verified context. Mutation services
  // still independently recheck and lock authorization in their write transaction.
  const result=await withSpesRead(tx=>createSpesRepository(tx).list(query));
  return {directory,query,...result,capabilities:getSpesDemoCapabilities(context)};
}
export type SpesDirectoryPage=Awaited<ReturnType<typeof loadSpesDirectory>>;
