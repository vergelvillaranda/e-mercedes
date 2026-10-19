"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { APPROVED_WORKBOOKS, IMPORT_LIMITS, mayPreviewImport, previewSourceKey, type ImportBatch, type ImportPreview, type ImportedTupadRecord } from "@/features/tupad/import/model";
import { readLocalWorkbook, safeWorkbookError, WorkbookError } from "@/features/tupad/import/ooxml";
import { parseTupadWorkbook } from "@/features/tupad/import/parse";

type PreviewCapabilities={view:boolean;import?:boolean};
type Session={capabilities:PreviewCapabilities;records:ImportedTupadRecord[];batches:ImportBatch[];draft:ImportPreview|null;busy:boolean;error:string;
  read:(file:File)=>Promise<void>;accept:()=>boolean;discard:()=>void;clear:()=>void};
const PreviewSession=createContext<Session|null>(null);
export function TupadPreviewSession({children,capabilities}:{children:ReactNode;capabilities:PreviewCapabilities}){
  const [records,setRecords]=useState<ImportedTupadRecord[]>([]),[batches,setBatches]=useState<ImportBatch[]>([]);
  const [draft,setDraft]=useState<ImportPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const generation=useRef(0),accepted=useRef(new Set<string>()),reading=useRef(false);
  const invalidate=useCallback(()=>{generation.current++;accepted.current.clear();},[]);
  const discard=useCallback(()=>{generation.current++;reading.current=false;setDraft(null);setError("");setBusy(false);},[]);
  const clear=useCallback(()=>{discard();accepted.current.clear();setRecords([]);setBatches([]);},[discard]);
  useEffect(()=>{
    const hidden=()=>{if(document.visibilityState==="hidden")clear();};
    window.addEventListener("pagehide",clear);document.addEventListener("visibilitychange",hidden);
    return()=>{invalidate();window.removeEventListener("pagehide",clear);document.removeEventListener("visibilitychange",hidden);};
  },[clear,invalidate]);
  async function read(file:File){
    if(!mayPreviewImport(capabilities)){setError("Import preview is not authorized.");return;}
    if(reading.current)return;
    const run=++generation.current;reading.current=true;setDraft(null);setError("");setBusy(true);
    try{
      if(!(APPROVED_WORKBOOKS as readonly string[]).includes(file.name))throw new WorkbookError("Select one of the three approved original workbook filenames.");
      if(!/\.xlsx$/i.test(file.name)||!["","application/octet-stream","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(file.type))throw new WorkbookError("Only supported .xlsx workbooks are accepted. No macros or legacy .xls files.");
      if(!file.size||file.size>IMPORT_LIMITS.fileBytes)throw new WorkbookError("Select a nonempty workbook no larger than 8 MB.");
      const bytes=await file.arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),byte=>byte.toString(16).padStart(2,"0")).join("");
      if(accepted.current.has(previewSourceKey(file.name,digest)))throw new WorkbookError("This exact workbook has already been accepted in this temporary session. No duplicate source rows added.");
      const workbook=await readLocalWorkbook(bytes);
      const preview=parseTupadWorkbook(workbook,file.name,digest,new Date().toISOString(),records);
      if(run===generation.current)setDraft(preview);
    }catch(error){if(run===generation.current)setError(safeWorkbookError(error));}
    finally{if(run===generation.current){reading.current=false;setBusy(false);}}
  }
  function accept(){
    if(!mayPreviewImport(capabilities)||!draft||accepted.current.has(previewSourceKey(draft.sourceFile,draft.fingerprint)))return false;
    const reviewed=draft.records.filter(record=>record.validation!=="rejected");
    if(!reviewed.length||records.length+reviewed.length>IMPORT_LIMITS.rows){setError("No acceptable rows, or the 20,000-record temporary session limit would be exceeded. Clear the session first.");return false;}
    accepted.current.add(previewSourceKey(draft.sourceFile,draft.fingerprint));
    setRecords(previous=>[...previous,...reviewed]);
    setBatches(previous=>[...previous,...draft.batches.map(batch=>({...batch,recordCount:reviewed.filter(row=>row.batchId===batch.id).length}))]);
    setDraft(null);return true;
  }
  return <PreviewSession.Provider value={{capabilities,records,batches,draft,busy,error,read,accept,discard,clear}}>{children}</PreviewSession.Provider>;
}
export function useTupadPreview(){const session=useContext(PreviewSession);if(!session)throw new Error("TUPAD preview boundary unavailable.");return session;}
