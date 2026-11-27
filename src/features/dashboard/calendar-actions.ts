"use server";
import {revalidatePath} from "next/cache";
import {requireActiveProfile} from "@/lib/auth/server";
import {requireTupadActionOrigin} from "@/features/tupad/persistence/action-origin";
import {loadOfficeCalendar,writeOfficeActivity} from "./calendar.server";

export async function readDashboardCalendar(month:string){
 try{await requireTupadActionOrigin();return {ok:true as const,data:await loadOfficeCalendar(await requireActiveProfile(),month)};}
 catch{return {ok:false as const,error:'Calendar could not be loaded.'};}
}
export async function saveDashboardActivity(action:'create'|'update'|'delete'|'restore',input:unknown){
 try{await requireTupadActionOrigin();if(!['create','update','delete','restore'].includes(action))throw Error('INVALID_ACTION');const data=await writeOfficeActivity(await requireActiveProfile(),action,input);revalidatePath("/dashboard");revalidatePath("/calendar");return {ok:true as const,data};}
 catch{return {ok:false as const,error:'Activity was not saved. Check permissions, refresh, and try again.'};}
}
