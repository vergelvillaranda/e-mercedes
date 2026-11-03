import { useState } from "react";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { TupadDirectoryTable } from "../../../src/features/tupad/management/directory-table";
import { parseTupadDirectoryParams } from "../../../src/features/tupad/management/read-model";
import type { TupadDirectoryPage } from "../../../src/features/tupad/management/live-records.server";
import { TUPAD_SOURCE_BATCHES } from "../../../src/features/tupad/management/model";

// Component-only router/data boundary; no production SQL, Auth or write actions.
export function TupadDirectoryFixture() {
  const [query,setQuery]=useState(parseTupadDirectoryParams("Beneficiaries",{}));
  const total=query.search?1:21;
  const records:TupadDirectoryPage["records"]=Array.from({length:Math.max(0,Math.min(query.pageSize,total-(query.page-1)*query.pageSize))},(_,index)=>({
    id:`fixture-${index}`,personId:`fixture-person-${index}`,category:"Beneficiaries",year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,values:{firstName:"Fictional",lastName:query.search||`Participant ${(query.page-1)*query.pageSize+index+1}`},
    duplicateReview:false,workflowStatus:null,paymentStatus:null,registrationState:null,participationKind:"HISTORICAL_REGISTRY",version:1,duplicateWarning:false,
  }));
  const page:TupadDirectoryPage={query,total,records,batches:[{...TUPAD_SOURCE_BATCHES[0]}],summary:{records:21,batches:1,years:1,review:0}};
  const router={replace:(href:string)=>setQuery(parseTupadDirectoryParams("Beneficiaries",Object.fromEntries(new URL(href,"http://127.0.0.1:4318").searchParams)))} as AppRouterInstance;
  return <AppRouterContext.Provider value={router}><PathnameContext.Provider value="/programs/tupad/beneficiaries"><main className="page-container"><h1>Fictional directory component check</h1><TupadDirectoryTable page={page} columns={[{id:"name",label:"Name",value:row=>`${row.values.firstName} ${row.values.lastName}`},{id:"days",label:"Workdays",value:()=>"Not provided"}]}/><output data-testid="directory-query">{JSON.stringify(query)}</output></main></PathnameContext.Provider></AppRouterContext.Provider>;
}
