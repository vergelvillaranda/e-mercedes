"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { createUserDraftStore } from "./draft-store";
import { ACCOUNT_STATUSES, USER_ROLES, PROPOSABLE_ROLES, PROFILE_DRAFT_FORM, ROLE_DRAFT_FORM, DISABLE_DRAFT_FORM,
  USER_DRAFT_REPLY, accountSearchValues, findDemoAccount, roleLabel, type DemoAccount, type DraftOperation, type UsersCapabilities } from "./model";

const filters: readonly RecordFilter<DemoAccount>[] = [
  {label:"Role",value:row=>row.role,options:USER_ROLES.map(value=>({value,label:roleLabel(value)}))},
  {label:"Account status",value:row=>row.accountStatus,options:ACCOUNT_STATUSES.map(value=>({value,label:value}))},
];
const getRowId=(row:DemoAccount)=>row.id;
function AccountStatus({status}:{status:DemoAccount["accountStatus"]}) {
  return <StatusBadge status={status} variant={status==="ACTIVE"?"success":"neutral"}/>;
}
export function UserRecordDetail({records,recordId}:{records:readonly DemoAccount[];recordId:unknown}) {
  const row=findDemoAccount(records,recordId);
  return <RecordDetailDialog triggerLabel={row?`View ${row.fullName}`:"View unavailable account"} trigger={row?.fullName}
    title={row?.fullName??"Account unavailable"} description="Fictional directory entry only. No Supabase identity or credentials are loaded."
    unavailable={!row} status={row&&<AccountStatus status={row.accountStatus}/>} sections={row?[
      {title:"Directory information",fields:[{label:"Display name",value:row.fullName},{label:"Canonical username",value:row.username},{label:"Assigned role",value:roleLabel(row.role)},{label:"Account status",value:row.accountStatus}]},
      {title:"Program access",fields:[{label:"Explicit program assignments",value:row.programs.join(", ")||"No explicit program assignments"},
        {label:"Scope note",value:row.role==="SUPER_ADMIN"?"SUPER_ADMIN program scope applies; actual operation grants are still required.":"Assignments alone do not grant operation permissions."}]},
      {title:"Preview boundary",fields:[{label:"Synthetic reference",value:row.id},{label:"Source version",value:row.version},{label:"Position",value:"Approved position lookup is not connected."}]},
    ]:[]}/>;
}

export function UsersWorkspace({records,capabilities}:{records:readonly DemoAccount[];capabilities:UsersCapabilities}) {
  const [store]=useState(()=>createUserDraftStore(records));
  const drafts=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getServerSnapshot);
  const [selection,setSelection]=useState<{row:DemoAccount;operation:DraftOperation;nonce:string}|null>(null);
  const [open,setOpen]=useState(false),[feedback,setFeedback]=useState("");
  const workspace=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement|null>(null);
  const columns=useMemo<readonly RecordColumn<DemoAccount>[]>(()=>[
    {id:"name",label:"Display name",value:row=>row.fullName,render:row=><UserRecordDetail records={records} recordId={row.id}/>},
    {id:"username",label:"Canonical username",value:row=>row.username},
    {id:"role",label:"Role",value:row=>roleLabel(row.role)},
    {id:"status",label:"Account status",value:row=>row.accountStatus,render:row=><AccountStatus status={row.accountStatus}/>},
    {id:"programs",label:"Program assignments",value:row=>row.programs.join(", ")||"None explicit"},
    ...(capabilities.profileDraft||capabilities.roleDraft||capabilities.disableDraft?[{id:"actions",label:"Draft review",sortable:false,value:()=>"",render:(row:DemoAccount)=>row.role==="SUPER_ADMIN"?<span className="text-xs text-muted-foreground">Protected account</span>:<div className="flex flex-wrap gap-2">
      {([capabilities.profileDraft?"profile-draft":null,capabilities.roleDraft?"role-draft":null,capabilities.disableDraft&&row.accountStatus==="ACTIVE"?"disable-draft":null] as (DraftOperation|null)[]).filter((operation):operation is DraftOperation=>operation!==null).map(operation=><Button key={operation} type="button" variant="outline" size="sm"
        aria-label={`${operation==="profile-draft"?"Draft profile correction":operation==="role-draft"?"Draft role request":"Draft disable request"} for ${row.fullName}`}
        onClick={event=>{trigger.current=event.currentTarget;setSelection({row,operation,nonce:crypto.randomUUID()});setOpen(true);}}>{operation==="profile-draft"?"Profile draft":operation==="role-draft"?"Role draft":"Disable draft"}</Button>)}
      {row.accountStatus==="DISABLED"&&<span className="text-xs text-muted-foreground">Reactivation policy pending</span>}
    </div>}]:[]),
  ],[records,capabilities.profileDraft,capabilities.roleDraft,capabilities.disableDraft]);
  if(!capabilities.view)return <p role="alert">User administration access is unavailable.</p>;
  const existing=selection&&drafts.find(draft=>draft.targetId===selection.row.id&&draft.change.operation===selection.operation)?.change;
  const operation=selection?.operation;
  return <div ref={workspace} className="grid min-w-0 gap-5">
    <PageHeader title="User Administration" description="Review fictional office accounts, roles and explicit program assignments."/>
    <aside aria-label="User administration simulation notice" className="rounded-lg border border-primary/20 bg-accent p-4 text-sm">
      <p className="font-medium">Fictional demonstration only · No account changes</p>
      <p className="mt-2">Directory entries are fictional. Reviews create temporary planning drafts only, not approvals. Reloading or leaving clears drafts. No identity, profile, role, assignment or account status is changed.</p>
      <p className="mt-2">Role delegation, provisioning, reactivation and assignment authority require owner approval. No invitations, password resets or persistent audit events are generated.</p>
    </aside>
    <div className="policy-actions flex flex-wrap gap-2">
      <Button type="button" disabled>Create account — policy pending</Button>
      <Button type="button" variant="outline" disabled>Apply account changes — unavailable</Button>
      <Button type="button" variant="outline" disabled>Program assignment changes — policy pending</Button>
      {capabilities.creationChecklist&&<RecordDetailDialog triggerLabel="Review creation requirements" trigger="Review creation requirements" title="Account creation requirements" description="Read-only preparation checklist. Account creation is disabled pending identity-management approval." sections={[
        {title:"Existing identity model",fields:[{label:"Identity provider",value:"Supabase Auth only; app.profiles.id must match the Auth user UUID."},{label:"Profile fields",value:"Display name and canonical username; role, status, approved position lookup and explicit assignments."},{label:"Canonical username rule",value:"3–64 lowercase letters, digits, periods, underscores or hyphens; first character a letter or digit."}]},
        {title:"Approval required",fields:[{label:"Provisioning",value:"Invitation versus operator provisioning, initial status and identity verification."},{label:"Security and recovery",value:"Role delegation, target scope, assignment authority, last-active-administrator locking, transactional audit and cross-service recovery."}]},
      ]}/>}
    </div>
    {feedback&&<p role="status" className="text-sm text-primary">{feedback}</p>}
    <p className="text-xs text-muted-foreground">Select a name for details. Table state is preserved when dialogs close. Missing assignments are shown explicitly; they do not imply unrestricted access.</p>
    <RecordsTable label="fictional office accounts" records={records} columns={columns} getRowId={getRowId} searchValues={accountSearchValues} filters={filters}
      emptyTitle="No fictional accounts" emptyDescription="No demonstration directory entries are available."/>
    {selection&&<RecordFormDialog key={selection.nonce} allowed mode="edit" open={open} onOpenChange={setOpen} hideTrigger triggerLabel="Review draft"
      title={operation==="profile-draft"?"Draft profile correction":operation==="role-draft"?"Draft role request":"Draft disable request"}
      description={`For ${selection.row.fullName}. This reviews a local proposal only. The directory and account remain unchanged.`}
      schema={operation==="profile-draft"?PROFILE_DRAFT_FORM:operation==="role-draft"?ROLE_DRAFT_FORM:DISABLE_DRAFT_FORM}
      fields={operation==="profile-draft"?[{name:"fullName",label:"Proposed display name",required:true,maxLength:200,description:"Nonempty existing profile rule; provisional 200-character UI limit. Use fictional information only."}]:operation==="role-draft"?[{name:"proposedRole",label:"Proposed role",type:"select",options:PROPOSABLE_ROLES.map(value=>({value,label:roleLabel(value)}))}]:[{name:"proposedStatus",label:"Proposed account status",type:"select",options:[{value:"DISABLED",label:"DISABLED"}],description:"No session is revoked and no account is disabled."}]}
      defaultValues={operation==="profile-draft"?{fullName:existing?.operation==="profile-draft"?existing.fullName:selection.row.fullName}:operation==="role-draft"?{proposedRole:existing?.operation==="role-draft"?existing.proposedRole:selection.row.role}:{proposedStatus:"DISABLED"}}
      submitLabel="Review draft" confirmDiscard successMessage={false} feedback={{ scope: "draft", subject: "request" }}
      finalFocus={()=>trigger.current?.isConnected?trigger.current:workspace.current?.querySelector<HTMLInputElement>('input[type="search"]')??false}
      onSave={async values=>{
        const response=await fetch("/administration/users/review",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({targetId:selection.row.id,expectedVersion:selection.row.version,submissionId:selection.nonce,operation,...values}),signal:AbortSignal.timeout(10000)});
        if(!response.ok)return {ok:false,reason:[401,403].includes(response.status)?"forbidden":response.status===409?"conflict":"unavailable"};
        const parsed=USER_DRAFT_REPLY.safeParse(await response.json());if(!parsed.success||parsed.data.submissionId!==selection.nonce||parsed.data.targetId!==selection.row.id||parsed.data.change.operation!==operation)return {ok:false};
        const result=store.stage(parsed.data,capabilities);if(result.ok)setFeedback("Local planning draft reviewed — NOT APPLIED. Directory and account unchanged. Reloading clears drafts.");return result;
      }}/>}
    <section aria-labelledby="user-drafts-title" className="rounded-lg border bg-card p-4">
      <h2 id="user-drafts-title" className="font-heading text-lg font-medium">Local planning drafts</h2>
      <p className="mt-2 text-sm text-muted-foreground">NOT APPLIED · Policy approval pending. These are not audit records. At most 32 drafts per mounted workspace.</p>
      {drafts.length?<ul className="mt-3 grid gap-3">{drafts.map(draft=><li key={`${draft.targetId}-${draft.change.operation}`} className="break-words rounded-md border p-3 text-sm">
        <p className="font-medium">{findDemoAccount(records,draft.targetId)?.fullName}</p>
        <p>{draft.change.operation==="profile-draft"?`Proposed display name: ${draft.change.fullName}`:draft.change.operation==="role-draft"?`Proposed role: ${roleLabel(draft.change.proposedRole)}`:"Proposed account status: DISABLED"}</p>
        <p className="text-xs text-muted-foreground">Planning only · directory source version {draft.targetVersion} · reopen the corresponding draft action to revise.</p>
      </li>)}</ul>:<p className="mt-3 text-sm">No local drafts.</p>}
    </section>
  </div>;
}
