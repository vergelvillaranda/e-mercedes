import { canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";

// Shared policy and presentation only. Database helpers belong in active-record.server.ts.
export function canManageSpesTrash(context:AuthorizationContext,action:"archive"|"restore"){
 return (action==="archive"?context.role.key==="SUPER_ADMIN":["SUPER_ADMIN","ADMIN"].includes(context.role.key))&&canPerformProgramOperation(context,"SPES","spes.view")&&canPerformProgramOperation(context,"SPES",`spes.${action}`);
}
export function deletableSpesApplicant(row:{directory:string;sourceSha256:string|null;sourceFile:string|null;applicationStatus:string|null}){
 return row.directory==="Applicants"&&["Applied","Endorsed"].includes(row.applicationStatus??"");
}
export type SpesTrashRow={id:string;name:string;version:number;deletedBy:string;deletedAt:string;expiresAt:string};
