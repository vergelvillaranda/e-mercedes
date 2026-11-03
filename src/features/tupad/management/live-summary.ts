export type TupadCountRow={category:string;decision:string|null;workflow:string|null;year:number;count:number};

/** Counts participations, never unique people, payments or inferred monthly applications. */
export function summarizeTupadCounts(rows:readonly TupadCountRow[],status="all") {
  const counts=new Map<string,number>();let beneficiaries=0,applicants=0;
  for(const row of rows){
    if(!Number.isSafeInteger(row.count)||row.count<0)throw new Error("INVALID_TUPAD_COUNT");
    if(row.category==="Beneficiaries")beneficiaries+=row.count;
    else if(row.category==="Applicants")applicants+=row.count;
    else throw new Error("INVALID_TUPAD_CATEGORY");
    const label=row.decision??row.workflow??"No recorded status";
    if(status==="all"||label===status)counts.set(label,(counts.get(label)??0)+row.count);
  }
  const statuses=Array.from(counts,([status,count])=>({status,count}));
  return {beneficiaries,applicants,counts:statuses,total:statuses.reduce((sum,row)=>sum+row.count,0)};
}
