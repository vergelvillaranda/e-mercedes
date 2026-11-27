import { useRef, useState } from "react";
import { toast } from "sonner";
import { TupadManagementContext, type Session } from "../../../src/features/tupad/management/session";
import { DeleteApplicantButton, RecentlyDeletedApplicants } from "../../../src/features/tupad/management/trash-panel";
import { TupadDecisionDialog } from "../../../src/features/tupad/management/decision-dialog";
import { confirmTupadAction, type TupadFeedbackAction } from "../../../src/features/tupad/management/action-feedback";
import { TUPAD_SOURCE_BATCHES, type DecisionInput, type ManagedRecord } from "../../../src/features/tupad/management/model";
import { Button } from "../../../src/components/ui/button";

const record:ManagedRecord={id:"c3000000-0000-4000-8000-000000000001",personId:"c3000000-0000-4000-8000-000000000002",submissionId:"c3000000-0000-4000-8000-000000000003",category:"Applicants",participationKind:"MANUAL_ENTRY",year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,values:{firstName:"Synthetic",lastName:"Applicant"},version:1,applicationDecision:"Pending Review",workflowStatus:"Pending",paymentStatus:null,registrationState:null,duplicateWarning:false,duplicateReview:true};
export function TupadLifecycleFixture(){
 const params=new URLSearchParams(location.search),allowed=!params.has("denied");
 const [deleted,setDeleted]=useState(params.has("trash")),[requests,setRequests]=useState(0),[decision,setDecision]=useState<DecisionInput["action"]|null>(null);
 const running=useRef(false);
 const save=async(kind:TupadFeedbackAction)=>{
  if(running.current)return {ok:false,reason:"pending"};running.current=true;setRequests(n=>n+1);
  try{
   const result=await confirmTupadAction(()=>new Promise(resolve=>{window.addEventListener('fixture-commit',()=>resolve({ok:!params.has('fail'),error:params.has('fail')?'denied':undefined}),{once:true});}),kind,{success:m=>toast.success(m,{id:'fixture-tupad-action'}),error:m=>toast.error(m,{id:'fixture-tupad-action'})});
   if(result.ok&&kind==='archive')setDeleted(true);if(result.ok&&kind==='restore')setDeleted(false);return result;
  }finally{running.current=false;}
 };
 const session:Session={persistent:true,records:[record],capabilities:{view:true,create:allowed,update:allowed,decide:allowed,reopen:allowed,archive:allowed,restore:allowed},
  add:()=>save('add'),decide:input=>save(input.action),edit:()=>save('edit'),trash:action=>save(action)};
 const [reference]=useState(()=>new Date().toISOString());
 const expiresAt=new Date(Date.parse(reference)+(params.has('expired')?-1:72)*3600000).toISOString();
 return <TupadManagementContext.Provider value={session}><main>
  <h1>Synthetic TUPAD lifecycle fixture</h1><p data-testid="requests">{requests}</p>
  {!deleted?<><p>Active synthetic applicant</p><DeleteApplicantButton name="Fictional applicant" id={record.id} version={1} onDeleted={()=>{}}/>
   {allowed&&(['approve','not_approve','reopen'] as const).map(action=><Button key={action} onClick={()=>setDecision(action)}>{action}</Button>)}
  </>:<RecentlyDeletedApplicants data={{rows:[{id:record.id,name:'Synthetic Applicant',version:2,deletedAt:reference,expiresAt,deletedBy:'Synthetic administrator'}],total:1,page:1,pageSize:20,reference}}/>}
  {decision&&<TupadDecisionDialog record={{...record,applicationDecision:decision==='reopen'?'Approved':'Pending Review'}} action={decision} onClose={()=>setDecision(null)} onCompleted={()=>{}} finalFocus={()=>null}/>}
 </main></TupadManagementContext.Provider>;
}
