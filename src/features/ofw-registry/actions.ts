'use server';
import {revalidatePath} from 'next/cache';
import {z} from 'zod';
import {requireActiveProfile} from '@/lib/auth/server';
import {readOfwPage,readOfwDetail,readOfwHistory,writeOfw} from './service.server';
// Actor identity, source values, approvals and imports cannot be supplied by the client.
export async function loadOfwPage(input:unknown){try{return {ok:true as const,page:await readOfwPage(await requireActiveProfile(),input)};}catch{return {ok:false as const,error:'Registry access could not be verified. Retry or sign in again.'};}}
export async function loadOfwDetail(input:unknown){try{return {ok:true as const,record:await readOfwDetail(await requireActiveProfile(),z.uuid().parse(input))};}catch{return {ok:false as const,error:'Record access could not be verified.'};}}
export async function loadOfwHistory(input:unknown){try{const q=z.strictObject({id:z.uuid(),page:z.number().int().min(1).max(10000)}).parse(input);return {ok:true as const,...await readOfwHistory(await requireActiveProfile(),q.id,q.page)};}catch{return {ok:false as const,error:'History access could not be verified.'};}}
export async function changeOfwRecord(input:unknown){try{const result=await writeOfw(await requireActiveProfile(),input);revalidatePath('/programs/ofw');revalidatePath('/reports');return {ok:true as const,result};}catch{return {ok:false as const,error:'Save not confirmed. Check access, validation, record version or recovery eligibility. No automatic retry was made.'};}}
