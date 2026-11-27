'use client';
import {createContext,useContext,type ReactNode} from 'react';
import {ArchiveRestore,CalendarDays,BadgeCheck,CheckCircle2,ClipboardList,FilePenLine,Plus,ShieldAlert,Trash2,UserRound} from 'lucide-react';
export type RecordModalIntent='neutral'|'create'|'edit'|'details'|'approve'|'delete'|'restore'|'caution';
const ProgramScope=createContext<string|undefined>(undefined),ContentScope=createContext(false);
/** Visual scope only. No session, permissions, data, navigation, or mutation state. */
export function RecordModalScope({program,children}:{program:'TUPAD'|'SPES'|'JOB_FAIRS'|'CHILD_LABOR'|'OFW'|'CALENDAR';children:ReactNode}){return <ProgramScope.Provider value={program}>{children}</ProgramScope.Provider>;}
export function useRecordModalScope(){return useContext(ProgramScope);}
export function useRecordModalPopup(){return useContext(ContentScope);}
export function RecordModalContentScope({children}:{children:ReactNode}){const program=useRecordModalScope();return <ContentScope.Provider value={Boolean(program)}>{children}</ContentScope.Provider>;}
const icons={neutral:CheckCircle2,create:Plus,edit:FilePenLine,details:UserRound,approve:BadgeCheck,delete:Trash2,restore:ArchiveRestore,caution:ShieldAlert};
export function RecordModalHeading({intent='neutral',children}:{intent?:RecordModalIntent;children:ReactNode}){const enabled=useRecordModalScope(),Icon=enabled==='CALENDAR'&&['neutral','details'].includes(intent)?CalendarDays:(icons[intent]??ClipboardList);if(!enabled)return <>{children}</>;return <div className="record-modal-heading"><span className="record-modal-emblem" aria-hidden="true"><Icon/></span><div className="record-modal-heading-copy">{children}</div></div>;}

export function RecordModalNotice({children}:{children:ReactNode}){const enabled=useRecordModalScope();if(children==null)return null;return enabled?<div className="record-modal-notice">{children}</div>:<>{children}</>;}
