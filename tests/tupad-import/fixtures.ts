import { deflateRawSync } from "node:zlib";
import type { ImportCell, ImportSheet, ImportWorkbook } from "../../src/features/tupad/import/model";

/** Fictional values only. Never derived from operator rows. Structural headers
 * intentionally mirror the three approved workbooks; output stays in memory. */
const cell=(value:string,numeric=false):ImportCell=>({value,numeric});
const row=(number:number,values:Record<string,string>)=>({number,cells:Object.fromEntries(Object.entries(values).map(([key,value])=>[key,cell(value)]))});
export function payrollSheet(name:string,full=true):ImportSheet{
  const sheet:ImportSheet={name,rows:[row(1,{A:"Synthetic TUPAD template"}),row(11,{A:"Batch No."}),row(15,{A:"No.",B:"TUPAD ID No.",C:"RECEIVER",...(full?{N:"No. of days of work",O:"Amount of wages",P:"Total Amount"}:{})}),row(16,{C:"LAST NAME",D:"FIRST NAME",E:"MIDDLE NAME",F:"EXT. NAME",G:"Address",...(full?{K:"Contact Number",L:"Sex",M:"Birthdate\n(mm/dd/yyyy)"}:{})}),row(17,{G:"Street",H:"Brgy.",I:"Municipality",J:"Province"})]};
  for(let index=0;index<14;index++)sheet.rows.push(row(18+index,{A:String(index+1),B:`SYNTHETIC-${String(index+1).padStart(3,"0")}`,C:`Fixture ${String(index+1).padStart(2,"0")}`,D:name==="PAYROLL"?"Fictional Beneficiary":"Fictional Applicant",G:"Invented Street",H:"Test Barangay",I:"Fictional Municipality",J:"Test Province",...(full?{K:"00012345678",L:"Not provided",M:"1990-01-15",N:"10",O:"570.25",P:"5702.50"}:{})}));
  sheet.rows.push(row(32,{A:"TOTAL",P:"79835.00"}),row(33,{}),row(34,{B:"Prepared by (synthetic footer)"}),row(35,{C:"LAST NAME",D:"FIRST NAME"}));
  return sheet;
}
export function historicalWorkbook():ImportWorkbook{
  return {date1904:false,sheets:[2024,2025].map(year=>({name:year===2024?"2024 ":"2025",rows:[row(1,{A:"Year",B:"First Name",C:"Middle Namr",D:"Last Name",E:"Ext. Name",F:"Birthdate",G:"Street/Purok",H:"Barangay",I:"Municipality",J:"Dependent"}),row(2,{A:String(year),B:"Fictional Historical",C:"Example",D:`Registry ${year}`,F:"1990-01-15",G:"Invented Street",H:"Test Barangay",I:"Fictional Municipality",J:"Source-dependent label"})]}))};
}
export function payrollWorkbook(full=true):ImportWorkbook{return {date1904:false,sheets:[payrollSheet("PAYROLL",full),payrollSheet("DIDNT WORK")]};}
const escape=(value:string)=>value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function checksum(bytes:Uint8Array){let crc=-1;for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^-1)>>>0;}
export function zipParts(entries:Record<string,string>,compressed=true):Buffer{
  const locals:Buffer[]=[],central:Buffer[]=[];let offset=0;
  for(const [name,text]of Object.entries(entries)){
    const data=Buffer.from(text),payload=compressed?deflateRawSync(data):data,filename=Buffer.from(name),crc=checksum(data);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(compressed?8:0,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(payload.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
    const directory=Buffer.alloc(46);directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6);directory.writeUInt16LE(compressed?8:0,10);directory.writeUInt32LE(crc,16);directory.writeUInt32LE(payload.length,20);directory.writeUInt32LE(data.length,24);directory.writeUInt16LE(filename.length,28);directory.writeUInt32LE(offset,42);
    locals.push(local,filename,payload);central.push(directory,filename);offset+=local.length+filename.length+payload.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(entries).length,8);end.writeUInt16LE(Object.keys(entries).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,directory,end]);
}
export function xlsxFixture(workbook:ImportWorkbook,extra:Record<string,string>={},shared=false):Buffer{
  const ns='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const entries:Record<string,string>={
    "[Content_Types].xml":'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    "xl/workbook.xml":`<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="${workbook.date1904?1:0}"/><sheets>${workbook.sheets.map((sheet,index)=>`<sheet name="${escape(sheet.name)}" sheetId="${index+1}" r:id="r${index+1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbook.sheets.map((_,index)=>`<Relationship Id="r${index+1}" Target="worksheets/sheet${index+1}.xml"/>`).join("")}</Relationships>`,
  };
  const strings:string[]=[];
  workbook.sheets.forEach((sheet,index)=>{entries[`xl/worksheets/sheet${index+1}.xml`]=`<worksheet ${ns}><sheetData>${sheet.rows.map(row=>`<row r="${row.number}">${Object.entries(row.cells).map(([column,cell])=>{const position=strings.push(cell.value)-1;return `<c r="${column}${row.number}" t="${cell.numeric?'n':shared?'s':'inlineStr'}">${cell.formula?'<f>1+1</f>':''}${cell.numeric?`<v>${escape(cell.value)}</v>`:shared?`<v>${position}</v>`:`<is><t>${escape(cell.value)}</t></is>`}</c>`;}).join("")}</row>`).join("")}</sheetData><mergeCells><mergeCell ref="A1:J1"/></mergeCells></worksheet>`;});
  if(shared)entries["xl/sharedStrings.xml"]=`<sst ${ns}>${strings.map(value=>`<si><t>${escape(value)}</t></si>`).join("")}</sst>`;
  return zipParts({...entries,...extra});
}
