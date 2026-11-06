"use client";
import type { ReactNode } from "react";
import { TupadManagementContext,type Session } from "./session";
import { getHistoricalTupadDetail } from "./historical-actions";
export function HistoricalTupadSession({children}:{children:ReactNode}) {
  const denied=async()=>({ok:false,reason:"denied"});
  const session:Session={persistent:true,records:[],capabilities:{view:true,create:false,update:false,writable:false,decide:false,reopen:false,archive:false,restore:false},add:denied,edit:denied,decide:denied,trash:denied,
    detail:async(id,directory)=>{const result=await getHistoricalTupadDetail({id,directory});if(!result.ok)throw new Error("Historical record unavailable");return result.data;}};
  return <TupadManagementContext.Provider value={session}>{children}</TupadManagementContext.Provider>;
}
