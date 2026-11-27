import "server-only";
import {canPerformProgramOperation} from "@/lib/auth/policy";
import {readSpesTrash} from "./lifecycle.server";
import { requirePageAccess } from "@/lib/auth/server";
import {canManageSpesTrash} from "./lifecycle";
import {spesLifecycleEnabled} from "./active-record.server";
import {spesApprovalEnabled} from "./approval.server";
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
  const lifecycle=spesLifecycleEnabled();
  const archive=lifecycle&&canManageSpesTrash(context,"archive"),restore=lifecycle&&canManageSpesTrash(context,"restore");
  const [result,trash]=await withSpesRead(tx=>Promise.all([
    createSpesRepository(tx).list(query),
    directory==="Applicants" && (archive||restore) ? readSpesTrash(tx,context.role.key==="SUPER_ADMIN") : [],
  ]));
  const base=getSpesDemoCapabilities(context);
  return {directory,query,...result,capabilities:{...base,export:canPerformProgramOperation(context,"SPES","spes.export"),approvalVisible:context.role.key==="SUPER_ADMIN"&&base.update,archive,restore,approve:spesApprovalEnabled()&&context.role.key==='SUPER_ADMIN'&&base.update},trash,reference:new Date().toISOString()};
}
export type SpesDirectoryPage=Awaited<ReturnType<typeof loadSpesDirectory>>;
