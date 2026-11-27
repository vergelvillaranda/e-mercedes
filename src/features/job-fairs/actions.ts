'use server';
import {z} from 'zod';
import {createJobFairApplicant} from './create.server';
import {requireUser} from '@/lib/auth/server';
import {requireTupadActionOrigin} from '@/features/tupad/persistence/action-origin';
import {manageJobFair,readJobFairHistory} from './management.server';

export async function changeJobFairRecord(input:unknown){
 try{await requireTupadActionOrigin();const user=await requireUser();return {ok:true as const,data:await manageJobFair(user.id,input)};}
 catch{return {ok:false as const,error:'The record was not saved. Check access, feature activation, version and the recovery deadline.'};}
}
export async function loadJobFairHistory(id:unknown){
 try{await requireTupadActionOrigin();const user=await requireUser();return {ok:true as const,rows:await readJobFairHistory(user.id,z.uuid().parse(id))};}
 catch{return {ok:false as const,rows:[],error:'Activity history is unavailable.'};}
}

export async function addJobFairApplicant(input:unknown){
 try{await requireTupadActionOrigin();const user=await requireUser();return {ok:true as const,data:await createJobFairApplicant(user.id,input)};}
 catch{return {ok:false as const,error:'The applicant was not saved. Check access, required fields and manual-creation activation.'};}
}
