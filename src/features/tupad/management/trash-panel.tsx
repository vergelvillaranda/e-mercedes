"use client";
import Link from "next/link";
import {managedName,type ManagedRecord} from "./model";
import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { useTupadManagement } from "./session";
import { recoveryTime, type ApplicantTrashPage } from "./lifecycle";

export function DeleteApplicantButton({ id, version, name, onDeleted }: { id: string; version: number; name: string; onDeleted: () => void }) {
  const session = useTupadManagement();
  if(!session.capabilities.archive&&session.capabilities.approvalVisible)return <div className="border-t pt-2"><Button disabled variant="ghost" className="text-destructive">Delete Record</Button><p className="text-xs text-muted-foreground">Deletion requires TUPAD lifecycle activation, a restricted writer and archive permission. Approved records also require migration 0005.</p></div>;
  return <ConfirmationDialog allowed={Boolean(session.capabilities.archive && session.trash)} destructive triggerLabel="Delete Record" triggerVariant="ghost" triggerClassName="w-full justify-start border-t pt-2 text-destructive hover:bg-destructive/10"
    title={`Delete ${name}?`} description="The applicant will leave the active directory. An authorized administrator can restore it within 3 days (72 hours). Historical records and decision history are preserved."
    confirmLabel="Delete Record" pendingLabel="Deleting..." successMessage={false} onConfirm={async () => {
      const result = await session.trash!("archive", { id, expectedVersion: version });
      if (!result.ok) throw new Error("Deletion was not saved");
      onDeleted();
    }} />;
}
/** Display policy only; SQL still validates actor, eligibility, version and archive state. */
export function TupadRecordDelete({record,onDeleted}:{record:ManagedRecord;onDeleted:()=>void}){
 const {capabilities}=useTupadManagement();
 if(!capabilities.archive&&!capabilities.approvalVisible)return null;
 const reason=record.participationKind!=="MANUAL_ENTRY"?"Historical imported TUPAD records are protected from deletion. Only eligible manual records can be removed.":record.category!=="Applicants"?"This record is not an eligible manual applicant.":record.applicationDecision==="Approved"&&!capabilities.approvedTrash?"Deleting approved manual records requires approved-recovery activation.":null;
 if(reason)return <div className="border-t pt-2"><Button disabled variant="ghost" className="w-full justify-start text-destructive">Delete Record</Button><p className="text-xs text-muted-foreground">{reason}</p></div>;
 return <DeleteApplicantButton id={record.id} version={record.version} name={managedName(record.values)} onDeleted={onDeleted}/>;
}
export function RecentlyDeletedApplicants({ data }: { data: ApplicantTrashPage }) {
  const session = useTupadManagement();
  const [now, setNow] = useState(Date.parse(data.reference));
  useEffect(() => { const tick = () => setNow(Date.now()); tick(); const timer = setInterval(tick, 30000); return () => clearInterval(timer); }, [data.reference]);
  return <section id="recently-deleted" aria-label="Recently Deleted applicants" className="min-w-0 scroll-mt-6 space-y-3 rounded-xl border bg-card p-4">
    <h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><Trash2 className="size-4" aria-hidden="true"/>Recently Deleted</h2>
    <p className="text-sm text-muted-foreground">Restore manual applicants within 72 hours. Expired records stay on hold until an approved retention rule and database safeguards permit permanent deletion.</p>
    <p className="text-sm">{data.total} deleted applicants</p>
    {data.rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Applicant", "Deleted by", "Deleted at", "Recovery", "Actions"].map(h=><th scope="col" key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{data.rows.map(row=><tr key={`${row.id}:${row.version}`} className="border-t"><td className="p-2">{row.name}</td><td className="p-2">{row.deletedBy}</td><td className="p-2"><time dateTime={row.deletedAt}>{new Date(row.deletedAt).toLocaleString("en-PH", { timeZone:"Asia/Manila" })}</time></td><td className="p-2"><p>{recoveryTime(row.expiresAt, now)}</p><time dateTime={row.expiresAt} className="text-xs text-muted-foreground">Deadline: {new Date(row.expiresAt).toLocaleString("en-PH", {timeZone:"Asia/Manila"})}</time></td><td className="p-2">
        {Date.parse(row.expiresAt) > now && session.capabilities.restore ? <ConfirmationDialog intent="restore" allowed={Boolean(session.trash)} triggerLabel="Restore applicant" title={`Restore ${row.name}?`} description="Restore the applicant to the active directory with its original information and decision history preserved." confirmLabel="Restore applicant" successMessage={false} onConfirm={async()=>{
          const result=await session.trash!("restore",{id:row.id,expectedVersion:row.version});if(!result.ok)throw new Error("Restoration was not saved");
        }}/>:<span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><RotateCcw aria-hidden="true" className="size-3"/>Restoration unavailable</span>}
      </td></tr>)}</tbody></table></div>:<p className="text-sm text-muted-foreground">No recently deleted applicants.</p>}
    <nav aria-label="Recently Deleted pagination" className="flex gap-3 text-sm">
      {data.page>1&&<Link href={`?trashPage=${data.page-1}#recently-deleted`} className="text-primary underline">Previous deleted applicants</Link>}
      <span>Page {data.page} of {Math.max(1,Math.ceil(data.total/data.pageSize))}</span>
      {data.page*data.pageSize<data.total&&<Link href={`?trashPage=${data.page+1}#recently-deleted`} className="text-primary underline">Next deleted applicants</Link>}
    </nav>
  </section>;
}
