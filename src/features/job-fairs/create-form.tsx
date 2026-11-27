'use client';
import {startTransition,useRef} from 'react';
import {useRouter} from 'next/navigation';
import {Plus} from 'lucide-react';
import {toast} from 'sonner';
import {RecordFormDialog} from '@/components/records/record-form-dialog';
import {Button} from '@/components/ui/button';
import {addJobFairApplicant} from './actions';
import {jobFairCreateValues,JOB_FAIR_CREATE_UNAVAILABLE} from './create-model';

export function JobFairCreateForm({visible,allowed,year}:{visible:boolean;allowed:boolean;year:string}){
 const router=useRouter(),running=useRef(false),attempt=useRef<{id:string;payload:string}|null>(null);
 if(!visible)return null;
 if(!allowed)return <div className="grid max-w-sm gap-1"><Button disabled><Plus aria-hidden="true"/>Add Applicant</Button><p className="text-xs text-muted-foreground">{JOB_FAIR_CREATE_UNAVAILABLE}</p></div>;
 return <RecordFormDialog allowed mode="create" presentation="comfortable" title="Add Job Fair applicant" description="Create a manual applicant entry. No attendance, approval or employment outcome is inferred. Required fields are marked; age and gender are optional." triggerLabel="Add Applicant" triggerIcon={<Plus aria-hidden="true"/>} schema={jobFairCreateValues} fields={[{name:'fullName',label:'Applicant name',required:true,maxLength:500,placeholder:'Enter the applicant’s full name',section:'Applicant information'},{name:'age',label:'Age (optional)',inputMode:'numeric',maxLength:3,description:'Age as recorded · 0–120',section:'Applicant information'},{name:'gender',label:'Gender (optional)',maxLength:64,section:'Applicant information'},{name:'programYear',label:'Program year',required:true,inputMode:'numeric',maxLength:4,description:'Four-digit year · 1900–9999',section:'Program information'}]} defaultValues={{fullName:'',age:'',gender:'',programYear:year}} submitLabel="Add Applicant" successMessage={false} feedbackHandled notice={<div className="jf-form-note"><strong>New manual entry</strong><p>Required fields are marked *. Leave optional details blank when unknown. Creation and later changes are audited.</p></div>} confirmDiscard onSave={async values=>{
  if(running.current)throw Error('Saving');running.current=true;
  try{
   const payload=JSON.stringify(values);if(!attempt.current||attempt.current.payload!==payload)attempt.current={id:crypto.randomUUID(),payload};
   const result=await addJobFairApplicant({requestId:attempt.current.id,values});
   if(!result.ok){toast.error(result.error);return {ok:false};}
   toast.success('Job Fair applicant added successfully.');attempt.current=null;startTransition(()=>router.refresh());return {ok:true};
  }catch{toast.error('The applicant could not be saved. Please retry.');return {ok:false};}finally{running.current=false;}
 }}/>
}
