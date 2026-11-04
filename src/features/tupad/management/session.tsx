"use client";
import { Fragment, createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { type DecisionInput, type ManagedCreate, type ManagedRecord } from "./model";
import { registerTemporary, decideTemporary, type ManagedCapabilities as Capabilities } from "./temporary-workflow";
export type Session={trash?:(action:"archive"|"restore",input:{id:string;expectedVersion:number})=>Promise<{ok:boolean;reason?:string}>;persistent?:boolean;detail?:(id:string,directory:import("./model").TupadCategory)=>Promise<ManagedRecord>;edit?:(input:unknown)=>Promise<{ok:boolean;reason?:string}>;capabilities:Capabilities;records:ManagedRecord[];add:(input:ManagedCreate)=>Promise<{ok:boolean;reason?:string}>;decide:(input:DecisionInput)=>Promise<{ok:boolean;reason?:string}>};
export const TupadManagementContext=createContext<Session|null>(null);
const Context=TupadManagementContext;
/** Synthetic UI adapter only; not a PostgreSQL security boundary. No network,
 * durable browser storage, original workbook data, or live runtime binding. */
export function TupadManagementSession({capabilities,children}:{capabilities:Capabilities;children:ReactNode}){
  const [records,setRecords]=useState<ManagedRecord[]>([]);
  const store=useRef<ManagedRecord[]>([]);
  const [generation,setGeneration]=useState(0);
  useEffect(()=>{
    const reset=()=>{store.current=[];setRecords([]);setGeneration(value=>value+1);},hidden=()=>{if(document.visibilityState==="hidden")reset();};
    window.addEventListener("pagehide",reset);document.addEventListener("visibilitychange",hidden);
    return()=>{window.removeEventListener("pagehide",reset);document.removeEventListener("visibilitychange",hidden);};
  },[]);
  async function add(input:ManagedCreate){
    try{store.current=registerTemporary(store.current,input,capabilities);setRecords(store.current);return {ok:true};}catch{return {ok:false,reason:"refused"};}
  }
  async function decide(input:DecisionInput){
    try{store.current=decideTemporary(store.current,input,capabilities);setRecords(store.current);return {ok:true};}catch{return {ok:false,reason:"refused"};}
  }
  return <Context.Provider value={{capabilities,records,add,decide}}><Fragment key={generation}>{children}</Fragment></Context.Provider>;
}
export function useTupadManagement(){const session=useContext(Context);if(!session)throw new Error("TUPAD management boundary unavailable.");return session;}
