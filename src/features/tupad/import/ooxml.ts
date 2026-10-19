import { IMPORT_LIMITS, type ImportCell, type ImportWorkbook } from "./model";

/** Small, bounded OOXML reader: ZIP methods 0/8 only; no execution, relationship
 * fetching, formula evaluation, file extraction or external parsing service. */
export class WorkbookError extends Error { constructor(message: string) { super(message); this.name = "WorkbookError"; } }
const fail = (): never => { throw new WorkbookError("Unsupported or malformed workbook. Select an original supported .xlsx file."); };
const crc = (bytes: Uint8Array) => { let value = -1; for (const byte of bytes) { value ^= byte; for (let bit=0;bit<8;bit++) value=(value>>>1)^((value&1)?0xedb88320:0); } return (value^-1)>>>0; };
async function parts(buffer: ArrayBuffer) {
  if(buffer.byteLength>IMPORT_LIMITS.fileBytes) throw new WorkbookError("Workbook exceeds the 8 MB local preview limit.");
  const bytes=new Uint8Array(buffer),view=new DataView(buffer),decoder=new TextDecoder("utf-8",{fatal:true});
  let end=-1;
  for(let at=bytes.length-22;at>=Math.max(0,bytes.length-65557);at--)if(view.getUint32(at,true)===0x06054b50&&at+22+view.getUint16(at+20,true)===bytes.length){end=at;break;}
  if(end<0||view.getUint16(end+4,true)||view.getUint16(end+6,true))return fail();
  const count=view.getUint16(end+10,true),offset=view.getUint32(end+16,true),size=view.getUint32(end+12,true);
  if(!count||count>IMPORT_LIMITS.entries||view.getUint16(end+8,true)!==count||offset+size!==end)return fail();
  const result=new Map<string,Uint8Array>();let at=offset,total=0;
  for(let index=0;index<count;index++){
    if(at+46>end||view.getUint32(at,true)!==0x02014b50)return fail();
    const flags=view.getUint16(at+8,true),method=view.getUint16(at+10,true),checksum=view.getUint32(at+16,true),compressed=view.getUint32(at+20,true),expanded=view.getUint32(at+24,true);
    const length=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true),local=view.getUint32(at+42,true);
    if(at+46+length+extra+comment>end||flags&1||![0,8].includes(method)||expanded>IMPORT_LIMITS.partBytes||(total+=expanded)>IMPORT_LIMITS.expandedBytes)return fail();
    const name=decoder.decode(bytes.subarray(at+46,at+46+length));at+=46+length+extra+comment;
    if(!/^[\w\[\]./-]+$/.test(name)||name.startsWith("/")||name.split("/").includes("..")||result.has(name))return fail();
    if(/vbaProject|embeddings\/|externalLinks\//i.test(name))throw new WorkbookError("Macros, embedded objects and external-link workbooks are not supported.");
    if(local+30>offset||view.getUint32(local,true)!==0x04034b50||view.getUint16(local+8,true)!==method||view.getUint16(local+6,true)!==flags)return fail();
    const nameLength=view.getUint16(local+26,true),start=local+30+nameLength+view.getUint16(local+28,true);
    if(decoder.decode(bytes.subarray(local+30,local+30+nameLength))!==name||start+compressed>offset)return fail();
    let output:Uint8Array;
    if(method===0)output=bytes.slice(start,start+compressed);
    else{
      const stream=new Blob([bytes.slice(start,start+compressed)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const reader=stream.getReader(),chunks:Uint8Array[]=[];let used=0;
      try { while(true){const next=await reader.read();if(next.done)break;used+=next.value.length;if(used>expanded||used>IMPORT_LIMITS.partBytes){await reader.cancel();return fail();}chunks.push(next.value);} }
      finally{reader.releaseLock();}
      output=new Uint8Array(used);let cursor=0;for(const chunk of chunks){output.set(chunk,cursor);cursor+=chunk.length;}
    }
    if(output.length!==expanded||crc(output)!==checksum)return fail();result.set(name,output);
  }
  if(at!==end)return fail();return result;
}
export async function readLocalWorkbook(buffer:ArrayBuffer):Promise<ImportWorkbook>{
  const archive=await parts(buffer),decoder=new TextDecoder("utf-8",{fatal:true});
  const xml=(path:string)=>{
    const bytes=archive.get(path);if(!bytes)return fail();const text=decoder.decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(text))return fail();
    const doc=new DOMParser().parseFromString(text,"application/xml");if(doc.querySelector("parsererror"))return fail();return doc;
  };
  const workbook=xml("xl/workbook.xml"),relationships=xml("xl/_rels/workbook.xml.rels");
  const shared=archive.has("xl/sharedStrings.xml")?Array.from(xml("xl/sharedStrings.xml").getElementsByTagName("si"),si=>Array.from(si.getElementsByTagName("t"),t=>t.textContent??"").join("")):[];
  if(shared.length>IMPORT_LIMITS.cells)return fail();
  const formats=new Map<string,string>();const styles:string[]=[];
  if(archive.has("xl/styles.xml")){
    const doc=xml("xl/styles.xml");for(const format of doc.getElementsByTagName("numFmt")){const code=format.getAttribute("formatCode")??"";if(code.length>256)return fail();formats.set(format.getAttribute("numFmtId")??"",code);}
    for(const style of doc.getElementsByTagName("cellXfs")[0]?.children??[])styles.push(formats.get(style.getAttribute("numFmtId")??"")??"");
  }
  let cellCount=0;
  const sheets=[];
  for(const sheet of workbook.getElementsByTagName("sheet")){
    const id=sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    const relation=Array.from(relationships.getElementsByTagName("Relationship")).find(item=>item.getAttribute("Id")===id);
    if(!relation||relation.getAttribute("TargetMode")==="External")return fail();
    const target=relation.getAttribute("Target")??"",path=target.startsWith("/")?target.slice(1):`xl/${target}`;
    if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(path))return fail();
    const doc=xml(path),rows=[];let lastRow=0;
    for(const row of doc.getElementsByTagName("row")){
      const number=Number(row.getAttribute("r"));if(!Number.isInteger(number)||number<=lastRow||number>100000||rows.length>=IMPORT_LIMITS.rows)return fail();lastRow=number;
      const cells:Record<string,ImportCell>={};
      for(const cell of row.getElementsByTagName("c")){
        if(++cellCount>IMPORT_LIMITS.cells)return fail();
        const ref=cell.getAttribute("r")??"",column=ref.match(/^[A-Z]{1,3}/)?.[0];
        if(!column||ref!==column+number||column.length>2||cells[column])return fail();
        const type=cell.getAttribute("t"),raw=cell.getElementsByTagName("v")[0]?.textContent??"";
        if(type==="s"&&!/^\d+$/.test(raw))return fail();
        let value=type==="s"?shared[Number(raw)]:type==="inlineStr"?Array.from(cell.getElementsByTagName("t"),t=>t.textContent??"").join(""):raw;
        if(value===undefined)return fail();
        // Template padding is an empty cell, not oversized identifying text.
        // Nonblank over-limit content and Excel errors still fail validation.
        const blank=value.trim().length===0;
        const invalid=!blank&&value.length>IMPORT_LIMITS.text||type==="e"||type==="b";
        if(blank||value.length>IMPORT_LIMITS.text)value=""; // Never truncate accepted nonblank content.
        cells[column]={value,numeric:!type||type==="n",formula:cell.getElementsByTagName("f").length>0,invalid,format:styles[Number(cell.getAttribute("s")??0)]};
      }
      rows.push({number,cells});
    }
    sheets.push({name:sheet.getAttribute("name")??"",rows});
  }
  if(sheets.length>10)return fail();
  return {sheets,date1904:["1","true"].includes(workbook.getElementsByTagName("workbookPr")[0]?.getAttribute("date1904")??"")};
}
export function safeWorkbookError(error:unknown){return error instanceof WorkbookError?error.message:"Workbook could not be read safely. No records were accepted. Check its format or try a fresh .xlsx copy.";}
