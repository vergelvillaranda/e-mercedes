"use client";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import type { ImportBatch, ImportedTupadRecord } from "@/features/tupad/import/model";
import { IMPORT_FIELD_LABELS, importedFullName } from "@/features/tupad/import/parse";

export function ImportedRecordDetail({record,batch}:{record:ImportedTupadRecord;batch?:ImportBatch}){
  return <RecordDetailDialog triggerLabel={`View source row ${record.sourceRow} · ${importedFullName(record)}`} trigger={importedFullName(record)}
    title="TUPAD local source record" description="Private, temporary workbook preview. Not saved to the database. Missing values are not zero."
    status={<StatusBadge status={record.participation} variant="info"/>}
    notice={<p className="mb-4 rounded-lg border bg-accent p-3 text-sm">This is an operator-selected source record, not fictional demonstration data. Classification is not payment evidence. No payroll calculation or status assignment has occurred.</p>}
    sections={[
      {title:"Beneficiary / applicant",fields:["tupadId","firstName","middleName","lastName","extensionName","sex","birthdate","contact"].map(key=>({label:IMPORT_FIELD_LABELS[key as keyof typeof IMPORT_FIELD_LABELS],value:record.fields[key as keyof typeof record.fields]}))},
      {title:"Address and source fields",fields:["street","barangay","municipality","province","dependent"].map(key=>({label:IMPORT_FIELD_LABELS[key as keyof typeof IMPORT_FIELD_LABELS],value:record.fields[key as keyof typeof record.fields]}))},
      {title:"Participation, not payment",fields:[{label:"Category",value:record.category},{label:"Program year",value:record.year},{label:"Administrative batch / group",value:batch?.label},{label:"Official batch number",value:batch?.officialBatchNumber},{label:"Workflow status",value:record.workflowStatus},{label:"Reason for not working",value:record.category==="Applicants"?"Unknown unless supplied by separate evidence":null},...["daysWorked","dailyWage","totalAmount"].map(key=>({label:IMPORT_FIELD_LABELS[key as keyof typeof IMPORT_FIELD_LABELS],value:record.fields[key as keyof typeof record.fields]}))]},
      {title:"Source traceability",fields:[{label:"Source file",value:record.sourceFile},{label:"Source worksheet (original)",value:record.sourceSheet},{label:"Excel row",value:record.sourceRow},{label:"Validation",value:record.validation},{label:"Review notes",value:record.issues.join("\n")||"None"},{label:"Possible matching source rows (up to 10)",value:record.duplicateReferences.join("\n")||"None"},{label:"Database import timestamp",value:null}]},
    ]}/>;
}
