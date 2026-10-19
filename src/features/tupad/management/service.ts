import "server-only";
import { and, eq, or, sql } from "drizzle-orm";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { z } from "zod";
import { sanitizeTupadFailure, TupadPersistenceError, type PersistenceResult } from "../persistence/errors";
import type { TupadTransaction } from "../persistence/repository";
import { managedCreateSchema, managedName } from "./model";
import { canCreateManagedTupad } from "./policy";
import { tupadBatches, tupadCreatorAuthorizations, tupadPeople, tupadRecords } from "./schema";
import { insertManagedPerson, insertManagedRecord } from "./repository";

export async function managedContext(tx:TupadTransaction,userId:string){
  if(!z.uuid().safeParse(userId).success)throw new TupadPersistenceError("denied");
  const [profile]=await tx.select().from(profiles).where(eq(profiles.id,userId)).for("share");
  const [role]=profile?await tx.select().from(roles).where(eq(roles.id,profile.roleId)):[];
  const grants=role?await tx.select({key:permissions.key}).from(rolePermissions).innerJoin(permissions,eq(rolePermissions.permissionId,permissions.id)).where(eq(rolePermissions.roleId,role.id)):[];
  const assignments=await tx.select({key:userProgramAssignments.programKey}).from(userProgramAssignments).where(eq(userProgramAssignments.userId,userId));
  const context=resolveContext(userId,profile??null,role??null,grants.map(row=>row.key),assignments.map(row=>row.key));
  assertProgramAccess(context,"TUPAD","tupad.view");return context;
}
export function createManagedTupadService({db,getVerifiedUser}:{db:Database;getVerifiedUser:()=>Promise<AuthenticatedUser>}){
  return {
    async create(input:unknown):Promise<PersistenceResult<{id:string;version:number;duplicateWarning:boolean}>>{
      try{
        const user=await getVerifiedUser();
        const data=managedCreateSchema.safeParse(input);if(!data.success)throw new TupadPersistenceError("validation");
        const result=await db.transaction(async tx=>{
          const context=await managedContext(tx,user.id);
          const [capability]=context.role.key==="STAFF"?await tx.select({userId:tupadCreatorAuthorizations.userId}).from(tupadCreatorAuthorizations).where(eq(tupadCreatorAuthorizations.userId,user.id)):[];
          if(!canCreateManagedTupad(context,Boolean(capability)))throw new TupadPersistenceError("denied");
          const {values,batchId,year,category,submissionId,duplicateReview}=data.data;
          const [submitted]=await tx.select({id:tupadRecords.id}).from(tupadRecords).where(eq(tupadRecords.submissionId,submissionId)).limit(1);
          if(submitted)throw new TupadPersistenceError("duplicate");
          const [batch]=await tx.select({year:tupadBatches.year}).from(tupadBatches).where(eq(tupadBatches.id,batchId));
          if(!batch||batch.year!==year)throw new TupadPersistenceError("validation");
          // Literal parameterized matching. Candidates are not merged or denied
          // by name/ID uniqueness. A separate deliberate review is required.
          const full=managedName(values).normalize("NFKC").toLowerCase();
          const candidates=await tx.select({id:tupadRecords.id}).from(tupadRecords).innerJoin(tupadPeople,eq(tupadRecords.personId,tupadPeople.id)).where(or(
            values.tupadId?eq(tupadRecords.tupadId,values.tupadId):undefined,
            sql`lower(concat_ws(' ',${tupadPeople.firstName},${tupadPeople.middleName},${tupadPeople.lastName},${tupadPeople.extensionName}))=${full}`,
          )).limit(1);
          if(candidates.length&&!duplicateReview)throw new TupadPersistenceError("review_required");
          const optional=(key:string)=>values[key]||null;
          const person=await insertManagedPerson(tx,{firstName:values.firstName,lastName:values.lastName,middleName:optional("middleName"),extensionName:optional("extensionName"),sex:optional("sex"),birthdate:optional("birthdate"),contact:optional("contact"),street:optional("street"),barangay:optional("barangay"),municipality:optional("municipality"),province:optional("province"),createdBy:user.id});
          const record=await insertManagedRecord(tx,{personId:person.id,batchId,year,category,submissionId,participationKind:"MANUAL_ENTRY",workflowStatus:"Pending",paymentStatus:null,registrationState:null,
            tupadId:values.tupadId,daysWorked:values.daysWorked?Number(values.daysWorked):null,dailyWage:optional("dailyWage"),totalAmount:optional("totalAmount"),
            validationDisposition:candidates.length?"warning":"valid",validationIssues:candidates.length?["Possible duplicate or repeat participation; reviewed without merging."]:[],createdBy:user.id,updatedBy:user.id,
          });
          await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:user.id,action:"CREATE",entityType:"tupad_records",entityId:record.id,metadata:{source:"tupad_management",version:record.version,category}});
          return {...record,duplicateWarning:candidates.length>0};
        },{isolationLevel:"repeatable read"});
        return {ok:true,data:result};
      }catch(error){return {ok:false,error:sanitizeTupadFailure(error)};}
    },
    async edit(input:unknown):Promise<PersistenceResult<{id:string;version:number}>>{
      try{
        const parsed=z.object({id:z.uuid(),expectedVersion:z.number().int().positive(),workflowStatus:z.enum(["Pending","Approved","Released","Completed"])}).strict().safeParse(input);
        if(!parsed.success)throw new TupadPersistenceError("validation");
        const user=await getVerifiedUser();
        return {ok:true,data:await db.transaction(async tx=>{
          const context=await managedContext(tx,user.id);assertProgramAccess(context,"TUPAD","tupad.update");
          const [record]=await tx.update(tupadRecords).set({workflowStatus:parsed.data.workflowStatus,updatedBy:user.id}).where(and(eq(tupadRecords.id,parsed.data.id),eq(tupadRecords.version,parsed.data.expectedVersion),eq(tupadRecords.participationKind,"MANUAL_ENTRY"))).returning({id:tupadRecords.id,version:tupadRecords.version});
          if(!record)throw new TupadPersistenceError("conflict");
          await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:user.id,action:"UPDATE",entityType:"tupad_records",entityId:record.id,metadata:{source:"tupad_management",version:record.version}});return record;
        },{isolationLevel:"repeatable read"})};
      }catch(error){return {ok:false,error:sanitizeTupadFailure(error)};}
    },
  };
}
