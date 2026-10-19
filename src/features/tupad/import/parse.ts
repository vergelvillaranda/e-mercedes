import { APPROVED_WORKBOOKS, previewSourceKey, type ImportBatch, type ImportCell, type ImportField, type ImportMapping, type ImportPreview, type ImportWorkbook, type ImportedTupadRecord } from "./model";
import { WorkbookError } from "./ooxml";

const normalize=(text:string)=>text.normalize("NFKC").replace(/\s+/g," ").trim().toLowerCase();
const aliases:Record<string,ImportField>={
  year:"year","first name":"firstName","middle namr":"middleName","middle name":"middleName","last name":"lastName",
  "ext. name":"extensionName","ext name":"extensionName",birthdate:"birthdate","birthdate (mm/dd/yyyy)":"birthdate",
  "street/purok":"street",street:"street",barangay:"barangay","brgy.":"barangay",municipality:"municipality",province:"province",
  dependent:"dependent","tupad id no.":"tupadId","tupad id":"tupadId",sex:"sex","contact number":"contact",
  "no. of days of work":"daysWorked","days worked":"daysWorked","amount of wages":"dailyWage","daily wage":"dailyWage","total amount":"totalAmount",
};
const headerField=(value:string)=>Object.hasOwn(aliases,normalize(value))?aliases[normalize(value)]:undefined;
export const IMPORT_FIELD_LABELS:Record<ImportField,string>={year:"Program year",firstName:"First name",middleName:"Middle name",lastName:"Last name",extensionName:"Extension name",birthdate:"Birthdate",street:"Street / Purok",barangay:"Barangay",municipality:"Municipality",province:"Province",dependent:"Dependent (source value)",tupadId:"TUPAD ID",sex:"Sex",contact:"Contact",daysWorked:"Days worked",dailyWage:"Recorded wage (PHP)",totalAmount:"Recorded total (PHP)"};
export const importedFullName=(row:ImportedTupadRecord)=>[row.fields.firstName,row.fields.middleName,row.fields.lastName,row.fields.extensionName].filter(Boolean).join(" ")||"Name not provided";
export function dateOnly(cell:ImportCell,date1904:boolean,monthFirst:boolean):string|null{
  if(cell.numeric&&/^[0-9]+(?:\.[0-9]+)?$/.test(cell.value)){
    const days=Math.floor(Number(cell.value));if(days<0||days>110000||(!date1904&&days===60))return null;
    const base=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,31);
    return new Date(base+(days-(!date1904&&days>60?1:0))*86400000).toISOString().slice(0,10);
  }
  const text=cell.value.trim();let parts=text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!parts){
    const slash=text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(slash){
      const first=Number(slash[1]),second=Number(slash[2]);
      if(monthFirst||first<=12&&second>12)parts=[slash[0],slash[3],slash[1].padStart(2,"0"),slash[2].padStart(2,"0")];
      // With no declared ordering, accept only a mathematically unambiguous
      // day-first value. Never guess dates whose two components are <= 12.
      else if(first>12&&second<=12)parts=[slash[0],slash[3],slash[2].padStart(2,"0"),slash[1].padStart(2,"0")];
    }
  }
  if(!parts)return null;const iso=`${parts[1]}-${parts[2]}-${parts[3]}`,date=new Date(iso+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:null;
}
/** Exact decimal text only. Never multiply wages/days or infer disbursement. */
export function recordedMoney(value:string):string|null{
  const text=value.trim().replace(/^(?:PHP|₱)\s*/i,"");
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text))return null;
  const [whole,fraction=""]=text.replaceAll(",","").split(".");if(whole.length>12)return null;
  return `${whole.replace(/^0+(?=\d)/,"")}.${fraction.padEnd(2,"0")}`;
}
export function flagDuplicateCandidates(records:ImportedTupadRecord[],existing:readonly ImportedTupadRecord[]=[]){
  const identities=new Map<string,ImportedTupadRecord[]>();
  const recordKeys=new Map<string,string[]>();
  for(const record of [...existing,...records]){
    const full=[record.fields.firstName,record.fields.middleName,record.fields.lastName,record.fields.extensionName].filter(Boolean).join(" ");
    const keys=[record.fields.tupadId?"id:"+normalize(record.fields.tupadId):"",full?"name:"+normalize(full)+"|"+(record.fields.birthdate??"")+"|"+normalize(record.fields.barangay??"")+"|"+normalize(record.fields.municipality??""):""].filter(Boolean);
    recordKeys.set(record.id,keys);
    for(const key of keys){const matches=identities.get(key)??[];matches.push(record);identities.set(key,matches);}
  }
  for(const row of records){
    row.duplicateCandidates=[];row.duplicateReferences=[];
    for(const key of recordKeys.get(row.id)??[])for(const candidate of (identities.get(key)??[]).slice(0,11)){
      if(row.duplicateCandidates.length<10&&candidate.id!==row.id&&!row.duplicateCandidates.includes(candidate.id)){row.duplicateCandidates.push(candidate.id);row.duplicateReferences.push(`${candidate.sourceFile} · ${candidate.sourceSheet} · Excel row ${candidate.sourceRow}`);}
    }
    if(row.duplicateCandidates.length){row.issues.push("Possible duplicate or legitimate repeat participation. Review source rows; no records merged.");if(row.validation!=="rejected")row.validation="warning";}
  }
}
export function parseTupadWorkbook(workbook:ImportWorkbook,sourceFile:string,fingerprint:string,previewedAt:string,existing:readonly ImportedTupadRecord[]=[]):ImportPreview{
  if(!(APPROVED_WORKBOOKS as readonly string[]).includes(sourceFile)||!/^[a-f0-9]{64}$/.test(fingerprint))throw new WorkbookError("Select one of the three approved original workbook filenames.");
  const historical=sourceFile==="2024and2025_fromDOLE.xlsx",expected=historical?["2024","2025"]:["PAYROLL","DIDNT WORK"];
  if(workbook.sheets.length!==2||new Set(workbook.sheets.map(sheet=>sheet.name.trim())).size!==2||!expected.every(name=>workbook.sheets.some(sheet=>sheet.name.trim()===name)))throw new WorkbookError("Workbook worksheets do not match the approved format. No records were accepted.");
  const result:ImportPreview={sourceFile,fingerprint,batches:[],records:[],excluded:[],warnings:[]};
  for(const sheet of workbook.sheets){
    const name=sheet.name.trim(),year=historical?Number(name):2026,category=!historical&&name==="DIDNT WORK"?"Applicants":"Beneficiaries";
    const mapping:ImportMapping[]=[];let headerEnd=0;
    // Explicit field recognition works across merged, multi-row headers; merged
    // receiver/address group labels are not themselves data columns.
    const anchor=sheet.rows.find(row=>row.number<=(historical?5:35)&&Object.values(row.cells).some(cell=>headerField(cell.value)==="firstName")&&Object.values(row.cells).some(cell=>headerField(cell.value)==="lastName"));
    if(!anchor)throw new WorkbookError("Supported name headers were not found. No records were accepted.");
    for(const row of sheet.rows.filter(row=>historical?row.number===anchor.number:row.number>=anchor.number-1&&row.number<=anchor.number+1)){
      const recognized=Object.entries(row.cells).flatMap(([column,cell])=>{const field=headerField(cell.value);return field?[{column,field,sourceHeader:cell.value}]:[];});
      if(historical&&!recognized.some(entry=>entry.field==="firstName"))continue;
      if(!historical&&!recognized.some(entry=>["firstName","lastName","tupadId","street","municipality"].includes(entry.field)))continue;
      for(const entry of recognized){if(mapping.some(previous=>previous.field===entry.field&&previous.column!==entry.column))throw new WorkbookError("Ambiguous workbook field mapping. Review the source headers before import.");if(!mapping.some(previous=>previous.field===entry.field))mapping.push(entry);}
      headerEnd=Math.max(headerEnd,row.number);
    }
    const required=historical?["year","firstName","middleName","lastName","birthdate","street","barangay","municipality","dependent"]:["tupadId","firstName","middleName","lastName","street","barangay","municipality","province"];
    if(!required.every(field=>mapping.some(entry=>entry.field===field)))throw new WorkbookError("The workbook headers do not match a supported historical or payroll template.");
    // Wages are in an independent header row above name/address subheadings.
    if(!historical)for(const row of sheet.rows.filter(row=>row.number<=headerEnd&&row.number>=headerEnd-3))for(const [column,cell]of Object.entries(row.cells)){const field=headerField(cell.value);if(field&&!mapping.some(entry=>entry.field===field))mapping.push({column,field,sourceHeader:cell.value});}
    const sourceBatchId=`local-${previewSourceKey(sourceFile,fingerprint)}-${year}`;
    const batchId=`${sourceBatchId}-${name}`,batch:ImportBatch={id:batchId,sourceBatchId,label:historical?`${year} — DOLE Historical Records`:sourceFile==="2026Record300_292.xlsx"?"2026 Batch 300–292":"2026 Batch 988–952",year,sourceFile,sourceSheet:sheet.name,officialBatchNumber:null,provenance:historical?"DOLE historical administrative group":"Operator workbook",category,previewedAt,importedAt:null,recordCount:0,validation:"valid",mapping};
    if(!historical){const batchRow=sheet.rows.find(row=>Object.values(row.cells).some(cell=>normalize(cell.value)==="batch no."));
      const value=batchRow?.cells.C;if(value?.value.trim()&&!value.formula&&!value.invalid&&/^(?=.*\d)[A-Za-z0-9][A-Za-z0-9 /.-]{0,39}$/.test(value.value.trim()))batch.officialBatchNumber=value.value.trim();
    }
    result.batches.push(batch);
    for(const row of sheet.rows){
      const values=Object.values(row.cells),nonempty=values.filter(cell=>cell.value.trim()||cell.formula||cell.invalid);
      const exclude=(reason:ImportPreview["excluded"][number]["reason"])=>result.excluded.push({sheet:sheet.name,row:row.number,reason});
      if(!nonempty.length){exclude("Blank row");continue;}
      if(row.number<=headerEnd){exclude("Header / template");continue;}
      if([row.cells.A,row.cells.B].some(cell=>cell&&/^(?:grand\s+)?(?:sub\s*)?total\b/i.test(cell.value.trim()))){exclude("Total / subtotal");continue;}
      const cellFor=(field:ImportField)=>row.cells[mapping.find(entry=>entry.field===field)?.column??""];
      // The full payroll template places its total label under M, not A/B.
      // Only classify a name-free, unnumbered row as this additional summary.
      if(!cellFor("firstName")?.value.trim()&&!cellFor("lastName")?.value.trim()&&!/^\d+$/.test(row.cells.A?.value.trim()??"")&&values.some(cell=>/^(?:grand\s+)?(?:sub\s*)?total(?:\s+amount)?\s*[:.]?$/i.test(cell.value.trim()))){exclude("Total / subtotal");continue;}
      if(normalize(cellFor("firstName")?.value??"")==="first name"&&normalize(cellFor("lastName")?.value??"")==="last name"){exclude("Header / template");continue;}
      if(!cellFor("firstName")?.value.trim()&&!cellFor("lastName")?.value.trim()&&!cellFor("firstName")?.invalid&&!cellFor("lastName")?.invalid){
        // A numbered row with no name is questionable, not silently excluded.
        if(!/^\d+$/.test(row.cells.A?.value.trim()??"")&&(!historical||!cellFor("year")?.value.trim())){exclude("Header / template");continue;}
      }
      const fields={} as ImportedTupadRecord["fields"],issues:string[]=[];let rejected=false;
      for(const field of Object.keys(IMPORT_FIELD_LABELS).filter(field=>field!=="year") as Exclude<ImportField,"year">[]){
        const cell=cellFor(field);let value=cell?.value.trim()||null;
        if(cell?.invalid||value&&/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)){issues.push(`${IMPORT_FIELD_LABELS[field]}: unsupported cell type, size or control characters.`);rejected=true;value=null;}
        if(cell?.formula)issues.push(`${IMPORT_FIELD_LABELS[field]}: formula not executed; ${value?"cached value requires review":"no cached value available"}.`);
        if(value&&field==="birthdate"){
          const header=mapping.find(entry=>entry.field==="birthdate")?.sourceHeader??"";
          const declaredMonthFirst=/mm\/dd\/yyyy/i.test(header)||/m[^a-z]*d/i.test(cell?.format??"");
          const date=dateOnly(cell!,workbook.date1904,declaredMonthFirst);
          if(date&&!cell?.numeric&&!declaredMonthFirst&&/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value))issues.push("Birthdate: unambiguous text date normalized; verify against the original source cell.");
          if(!date){issues.push("Birthdate: invalid or ambiguous date; original cell requires review.");rejected=true;}value=date;
        }
        if(value&&["dailyWage","totalAmount"].includes(field)){const money=recordedMoney(value);if(money===null){issues.push(`${IMPORT_FIELD_LABELS[field]}: invalid, negative or unsupported precision; review required.`);rejected=true;}else if(field==="totalAmount"&&money==="0.00")issues.push("Zero total: business classification unresolved; no release status assigned.");value=money;}
        if(value&&field==="daysWorked"&&!/^\d{1,5}$/.test(value)){issues.push("Days worked: must be a nonnegative whole number; review required.");rejected=true;value=null;}
        if(value&&["tupadId","contact"].includes(field)&&cell?.numeric){
          // Restore explicit zero-padding only, never guess missing digits.
          if(/^0+$/.test(cell.format??"")&&/^\d+$/.test(value))value=value.padStart(cell.format!.length,"0");
          else issues.push(`${IMPORT_FIELD_LABELS[field]}: numeric source may have lost leading zeros; verify the source.`);
        }
        fields[field]=value;
      }
      if(!fields.firstName||!fields.lastName){issues.push("Name incomplete: review this source row; historical requiredness is not invented.");}
      if(!fields.firstName&&!fields.lastName){rejected=true;issues.push("No identifiable name fields.");}
      if(historical&&cellFor("year")?.value.trim()!==String(year)){issues.push("Source year is missing or differs from the worksheet year; review required.");rejected=true;}
      if(!historical&&!/^\d+$/.test(row.cells.A?.value.trim()??"")){issues.push("Missing template record number; confirm this is a record, not boilerplate.");rejected=true;}
      if(!historical&&category==="Beneficiaries"&&mapping.some(item=>item.field==="totalAmount")&&(!fields.daysWorked||!fields.dailyWage||!fields.totalAmount))issues.push("Payroll information is incomplete or absent; missing values are not zero and no payment status is inferred.");
      result.records.push({id:`${batchId}:r${row.number}`,batchId,year,category,participation:historical?"Historical registry":category==="Applicants"?"Didn't Work":"Payroll worksheet",workflowStatus:null,reasonNotWorking:null,sourceFile,sourceSheet:sheet.name,sourceRow:row.number,fields,validation:rejected?"rejected":issues.length?"warning":"valid",issues,duplicateCandidates:[],duplicateReferences:[]});
    }
  }
  flagDuplicateCandidates(result.records,existing);
  for(const batch of result.batches){const rows=result.records.filter(record=>record.batchId===batch.id);batch.recordCount=rows.length;batch.validation=rows.some(row=>row.validation==="rejected")?"rejected":rows.some(row=>row.validation==="warning")?"warning":"valid";}
  result.warnings.push("Participation is classified by the approved workbook and sheet mapping only. Workflow status remains unset; no Released or Completed status is inferred.");
  return result;
}
