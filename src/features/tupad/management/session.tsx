"use client";
import { Fragment, createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { managedCreateSchema, possibleManagedDuplicate, validSourceBatch, type ManagedCreate, type ManagedRecord } from "./model";
type Capabilities={view:boolean;create:boolean};
type Session={capabilities:Capabilities;records:ManagedRecord[];add:(input:ManagedCreate)=>Promise<{ok:boolean;reason?:string}>};
const Context=createContext<Session|null>(null);
/** Synthetic UI adapter only; not a PostgreSQL security boundary. No network,
 * durable browser storage, original workbook data, or live runtime binding. */
export function TupadManagementSession({capabilities,children}:{capabilities:Capabilities;children:ReactNode}){
  const [records,setRecords]=useState<ManagedRecord[]>([]);
  const [generation,setGeneration]=useState(0);
  useEffect(()=>{
    const reset=()=>{setRecords([]);setGeneration(value=>value+1);},hidden=()=>{if(document.visibilityState==="hidden")reset();};
    window.addEventListener("pagehide",reset);document.addEventListener("visibilitychange",hidden);
    return()=>{window.removeEventListener("pagehide",reset);document.removeEventListener("visibilitychange",hidden);};
  },[]);
  async function add(input:ManagedCreate){
    if(!capabilities.view||!capabilities.create)return {ok:false,reason:"forbidden"};
    const parsed=managedCreateSchema.safeParse(input);if(!parsed.success||!validSourceBatch(input.batchId,input.year))return {ok:false,reason:"validation"};
    if(records.some(row=>row.submissionId===input.submissionId))return {ok:false,reason:"conflict"};
    const duplicate=records.some(row=>possibleManagedDuplicate(row.values,input.values));
    if(duplicate&&!input.duplicateReview)return {ok:false,reason:"review_required"};
    const record:ManagedRecord={...parsed.data,id:crypto.randomUUID(),personId:crypto.randomUUID(),workflowStatus:"Pending",paymentStatus:null,registrationState:null,participationKind:"MANUAL_ENTRY",version:1,duplicateWarning:duplicate};
    setRecords(previous=>previous.some(row=>row.submissionId===input.submissionId)?previous:[...previous,record]);return {ok:true};
  }
  return <Context.Provider value={{capabilities,records,add}}><Fragment key={generation}>{children}</Fragment></Context.Provider>;
}
export function useTupadManagement(){const session=useContext(Context);if(!session)throw new Error("TUPAD management boundary unavailable.");return session;}
