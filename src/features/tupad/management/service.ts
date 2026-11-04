import "server-only";
import { applicationTable } from "@/db/namespace-sql";
import { assertActiveTupadRecord } from "./active-record.server";
import { and, eq, or, sql } from "drizzle-orm";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { z } from "zod";
import { sanitizeTupadFailure, TupadPersistenceError, type PersistenceResult } from "../persistence/errors";
import type { TupadTransaction } from "../persistence/repository";
import { participantCreateSchema, managedRecordEditSchema, managedName, applicationDecisionSchema, nextApplicationDecision } from "./model";
import { canCreateManagedTupad, canReviewManagedTupad } from "./policy";
import { tupadApplicationDecisions, tupadBatches, tupadCreatorAuthorizations, tupadPeople, tupadRecords, tupadReviewerAuthorizations } from "./schema";
import { insertManagedPerson, insertManagedRecord } from "./repository";

export async function managedContext(tx:TupadTransaction,userId:string,{lockProfile=true}:{lockProfile?:boolean}={}){
  if(!z.uuid().safeParse(userId).success)throw new TupadPersistenceError("denied");
  const lookup=tx.select().from(profiles).where(eq(profiles.id,userId));
  // Writers retain their existing lock. Read-only snapshot transactions cannot
  // SELECT FOR SHARE; they still resolve ACTIVE/grants/assignment afresh.
  const [profile]=lockProfile?await lookup.for("share"):await lookup;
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
        const data=participantCreateSchema.safeParse(input);if(!data.success)throw new TupadPersistenceError("validation");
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
          const record=await insertManagedRecord(tx,{personId:person.id,batchId,year,category,submissionId,participationKind:"MANUAL_ENTRY",workflowStatus:"Pending",paymentStatus:null,registrationState:null,applicationDecision:"Pending Review",
            tupadId:values.tupadId,daysWorked:values.daysWorked?Number(values.daysWorked):null,dailyWage:optional("dailyWage"),totalAmount:optional("totalAmount"),
            validationDisposition:candidates.length?"warning":"valid",validationIssues:candidates.length?["Possible duplicate or repeat participation; reviewed without merging."]:[],createdBy:user.id,updatedBy:user.id,
          });
          await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:user.id,action:"CREATE",entityType:"tupad_records",entityId:record.id,metadata:{source:"tupad_management",version:record.version,category}});
          return {...record,duplicateWarning:candidates.length>0};
        },{isolationLevel:"repeatable read"});
        return {ok:true,data:result};
      }catch(error){return {ok:false,error:sanitizeTupadFailure(error)};}
    },
    async decide(input:unknown):Promise<PersistenceResult<{id:string;version:number}>>{
      try{
        const user=await getVerifiedUser();
        const parsed=applicationDecisionSchema.safeParse(input);if(!parsed.success)throw new TupadPersistenceError("validation");
        const {id,expectedVersion,requestId,action,reason}=parsed.data;
        return {ok:true,data:await db.transaction(async tx=>{
          const context=await managedContext(tx,user.id);
          const capability=action==="reopen"?"reopen":"decide";
          const [designation]=context.role.key!=="SUPER_ADMIN"?await tx.select({userId:tupadReviewerAuthorizations.userId}).from(tupadReviewerAuthorizations).where(and(eq(tupadReviewerAuthorizations.userId,user.id),eq(tupadReviewerAuthorizations.capability,capability))):[];
          if(!canReviewManagedTupad(context,Boolean(designation)))throw new TupadPersistenceError("denied");
          const [replayed]=await tx.select({id:tupadApplicationDecisions.requestId}).from(tupadApplicationDecisions).where(eq(tupadApplicationDecisions.requestId,requestId)).limit(1);
          if(replayed)throw new TupadPersistenceError("duplicate");
          await assertActiveTupadRecord(tx,id);
          const [existing]=await tx.select({decision:tupadRecords.applicationDecision,kind:tupadRecords.participationKind,category:tupadRecords.category,version:tupadRecords.version}).from(tupadRecords).where(eq(tupadRecords.id,id)).limit(1);
          // Never reinterpret historical DIDNT WORK / payroll / registry rows,
          // or earlier manual beneficiary classifications, without evidence.
          const next=nextApplicationDecision(existing?.decision,action);
          if(!existing||existing.kind!=="MANUAL_ENTRY"||existing.category!=="Applicants"||existing.version!==expectedVersion||!next)throw new TupadPersistenceError("conflict");
          const [record]=await tx.update(tupadRecords).set({applicationDecision:next,updatedBy:user.id}).where(and(eq(tupadRecords.id,id),eq(tupadRecords.version,expectedVersion),eq(tupadRecords.applicationDecision,existing.decision!))).returning({id:tupadRecords.id,version:tupadRecords.version});
          if(!record)throw new TupadPersistenceError("conflict");
          await tx.execute(sql`INSERT INTO ${applicationTable("tupad_application_decisions")} (request_id,record_id,from_decision,to_decision,reason,actor_id,record_version) VALUES (${requestId},${id},${existing.decision},${next},${reason},${user.id},${record.version})`);
          // Reason belongs in authorized decision history, not general logs.
          await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:user.id,action:"UPDATE",entityType:"tupad_records",entityId:id,metadata:{source:"tupad_application_decision",action,from:existing.decision,to:next,version:record.version,requestId}});
          return record;
        },{isolationLevel:"repeatable read"})};
      }catch(error){return {ok:false,error:sanitizeTupadFailure(error)};}
    },
    async update(input:unknown):Promise<PersistenceResult<{id:string;version:number}>>{
      try {
        const data=managedRecordEditSchema.safeParse(input);if(!data.success)throw new TupadPersistenceError("validation");
        const user=await getVerifiedUser();
        return {ok:true,data:await db.transaction(async tx=>{
          const context=await managedContext(tx,user.id);assertProgramAccess(context,"TUPAD","tupad.update");
          const {id,expectedVersion,values}=data.data;
          const [existing]=await tx.select({personId:tupadRecords.personId,version:tupadRecords.version}).from(tupadRecords).where(eq(tupadRecords.id,id)).for("update");
          if(!existing)throw new TupadPersistenceError("not_found");
          await assertActiveTupadRecord(tx,id);
          if(existing.version!==expectedVersion)throw new TupadPersistenceError("conflict");
          const optional=(key:string)=>values[key]||null;
          const personal={firstName:optional("firstName"),middleName:optional("middleName"),lastName:optional("lastName"),extensionName:optional("extensionName"),sex:optional("sex"),birthdate:optional("birthdate"),contact:optional("contact"),street:optional("street"),barangay:optional("barangay"),municipality:optional("municipality"),province:optional("province")};
          const [person]=await tx.select({firstName:tupadPeople.firstName,middleName:tupadPeople.middleName,lastName:tupadPeople.lastName,extensionName:tupadPeople.extensionName,
            sex:tupadPeople.sex,birthdate:tupadPeople.birthdate,contact:tupadPeople.contact,street:tupadPeople.street,barangay:tupadPeople.barangay,municipality:tupadPeople.municipality,province:tupadPeople.province})
            .from(tupadPeople).where(eq(tupadPeople.id,existing.personId)).for("update");
          if(!person)throw new TupadPersistenceError("not_found");
          const changed=Object.entries(personal).some(([key,value])=>person[key as keyof typeof personal]!==value);
          if(changed){
            const linked=await tx.select({id:tupadRecords.id}).from(tupadRecords).where(eq(tupadRecords.personId,existing.personId)).limit(2);
            if(linked.length>1)throw new TupadPersistenceError("review_required");
            await tx.update(tupadPeople).set({...personal,updatedAt:new Date()}).where(eq(tupadPeople.id,existing.personId));
          }
          const [record]=await tx.update(tupadRecords).set({tupadId:optional("tupadId"),daysWorked:values.daysWorked?Number(values.daysWorked):null,dailyWage:optional("dailyWage"),totalAmount:optional("totalAmount"),updatedBy:user.id})
            .where(and(eq(tupadRecords.id,id),eq(tupadRecords.version,expectedVersion))).returning({id:tupadRecords.id,version:tupadRecords.version});
          if(!record)throw new TupadPersistenceError("conflict");
          await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:user.id,action:"UPDATE",entityType:"tupad_records",entityId:id,metadata:{source:"tupad_record_edit",version:record.version}});
          return record;
        },{isolationLevel:"repeatable read"})};
      }catch(error){return {ok:false,error:sanitizeTupadFailure(error)};}
    },
    async edit(input:unknown):Promise<PersistenceResult<{id:string;version:number}>>{
      try{
        const parsed=z.object({id:z.uuid(),expectedVersion:z.number().int().positive(),workflowStatus:z.enum(["Pending","Approved","Released","Completed"])}).strict().safeParse(input);
        if(!parsed.success)throw new TupadPersistenceError("validation");
        const user=await getVerifiedUser();
        return {ok:true,data:await db.transaction(async tx=>{
          const context=await managedContext(tx,user.id);assertProgramAccess(context,"TUPAD","tupad.update");
          await assertActiveTupadRecord(tx,parsed.data.id);
          const [record]=await tx.update(tupadRecords).set({workflowStatus:parsed.data.workflowStatus,updatedBy:user.id}).where(and(eq(tupadRecords.id,parsed.data.id),eq(tupadRecords.version,parsed.data.expectedVersion),eq(tupadRecords.participationKind,"MANUAL_ENTRY"))).returning({id:tupadRecords.id,version:tupadRecords.version});
          if(!record)throw new TupadPersistenceError("conflict");
          await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:user.id,action:"UPDATE",entityType:"tupad_records",entityId:record.id,metadata:{source:"tupad_management",version:record.version}});return record;
        },{isolationLevel:"repeatable read"})};
      }catch(error){return {ok:false,error:sanitizeTupadFailure(error)};}
    },
  };
}
