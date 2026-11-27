'use server';
import {revalidatePath} from 'next/cache';
import {z} from 'zod';
import {requireActiveProfile} from '@/lib/auth/server';
import {readChildLaborDetail,readChildLaborHistory,writeChildLabor} from './service.server';
// No actor, role, access grant, import, or original-source setter is exposed to callers.
export async function changeChildLaborRecord(input:unknown){try{const result=await writeChildLabor(await requireActiveProfile(),input);revalidatePath('/programs/child-labor');return {ok:true as const,result};}catch{return {ok:false as const,error:'The record was not saved. Check access, required information, record version, or the recovery window.'};}}
export async function loadChildLaborDetail(input:unknown){try{const id=z.uuid().parse(input);return {ok:true as const,record:await readChildLaborDetail(await requireActiveProfile(),id)};}catch{return {ok:false as const,error:'Record access could not be verified.'};}}
export async function loadChildLaborHistory(input:unknown){try{const q=z.strictObject({id:z.uuid(),page:z.number().int().min(1).max(10000)}).parse(input);return {ok:true as const,...await readChildLaborHistory(await requireActiveProfile(),q.id,q.page)};}catch{return {ok:false as const,error:'History access could not be verified.'};}}
