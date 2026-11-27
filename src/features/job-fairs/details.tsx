'use client';
import {Eye,ShieldCheck} from 'lucide-react';
import {RecordDetailDialog} from '@/components/records/record-detail-dialog';
import {JobFairDetailActions} from './management-controls';
import type {JobFairRecord} from './model';
type Capabilities={visible:boolean;ready:boolean;edit:boolean;archive:boolean;restore:boolean};
export function JobFairDetails({row,capabilities,icon=false,menu=false}:{row:JobFairRecord;capabilities:Capabilities;icon?:boolean;menu?:boolean}){
 const manual=row.origin==='MANUAL';
 return <RecordDetailDialog triggerLabel={`View ${row.fullName}`} trigger={icon?<Eye aria-hidden="true"/>:menu?'View Details':row.fullName} title="Job Fair applicant details" description="Applicant profile and recorded history. Attendance and employment outcomes are not inferred."
 status={<div className="jf-badges"><span className="jf-badge">Active applicant</span><span className="jf-badge jf-badge-neutral">{manual?'Manual entry':'Historical record'}</span>{row.management?.corrected&&<span className="jf-badge jf-badge-aqua">Audited correction</span>}</div>}
 notice={<div className="jf-detail-note"><ShieldCheck aria-hidden="true"/><p>{manual?'Manually created entry. Changes are audited and original recorded values remain available.':'Historical information is preserved. Audited corrections update the displayed profile without overwriting original values.'}</p></div>}
 sections={[{title:'Applicant profile',fields:[{label:'Full name',value:row.fullName},{label:'Program year',value:row.programYear},{label:'Age as recorded',value:row.age},{label:'Gender',value:row.gender}]},{title:'Record information',fields:[{label:'Record origin',value:manual?'Manually created':'Historical import'},{label:'Created · Manila',value:row.createdAt?new Date(row.createdAt).toLocaleString('en-PH',{timeZone:'Asia/Manila'}):null},{label:'Identity review',value:row.needsReview?'Possible duplicate. Separate entry preserved for review.':'No duplicate flag recorded.'},{label:'Correction history',value:row.management?.corrected?'Updated through an audited correction.':'No correction recorded.'},{label:'Record ID',value:row.id},{label:'Creator profile ID',value:row.createdBy}]},{title:'Original recorded information',fields:[{label:'Original name',value:row.management?.originalName??row.fullName},{label:'Original age',value:row.management?row.management.originalAge:row.age},{label:'Original gender',value:row.management?row.management.originalGender:row.gender},{label:'Event association / outcome',value:'Not recorded'}]}]}
 footerActions={close=><JobFairDetailActions row={row} capabilities={capabilities} onSaved={close}/>}/>;
}
