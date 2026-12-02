import {z} from 'zod';
import {calendarDate,isReportingMonth} from './dates';
export const ACTIVITY_TYPES = ['Job Fair','Deadline','Meeting','Training','Other'] as const;
const text=(max:number)=>z.string().trim().max(max).refine(v=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v),'Remove control characters.');
const date=z.string().refine(v=>{try{calendarDate(v);return true;}catch{return false;}},'Enter a valid date.');
const time=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/,'Enter a start time.');
export const ACTIVITY_FORM_SCHEMA=z.strictObject({title:text(160).min(1,'Enter an event title.'),type:z.enum(ACTIVITY_TYPES),date,time,endDate:z.union([z.literal(''),date]),endTime:z.union([z.literal(''),time]),location:text(240),organizer:text(160),description:text(2000)})
 .superRefine((v,ctx)=>{if(Boolean(v.endDate)!==Boolean(v.endTime))ctx.addIssue({code:'custom',message:'Provide both end date and end time.',path:['endDate']});if(v.endDate&&v.endTime&&`${v.endDate}T${v.endTime}`<`${v.date}T${v.time}`)ctx.addIssue({code:'custom',message:'End must be at or after the start.',path:['endDate']});});
const validCalendarDate=(value:string)=>{try{calendarDate(value);return true;}catch{return false;}};
export const CALENDAR_EXPORT_QUERY=z.strictObject({
 month:z.string().refine(value=>isReportingMonth(value)&&value!=='9999-12','Enter a valid calendar month.'),
 type:z.union([z.literal('All'),z.enum(ACTIVITY_TYPES)]),
 date:z.string().optional().refine(value=>value===undefined||validCalendarDate(value),'Enter a valid calendar date.'),
}).superRefine((query,ctx)=>{if(query.date&&query.date.slice(0,7)!==query.month)ctx.addIssue({code:'custom',message:'Selected date must be in the requested month.',path:['date']});});
export type ActivityValues=z.infer<typeof ACTIVITY_FORM_SCHEMA>;
export type OfficeActivity=ActivityValues&{id:string;version:number;startsAt:string;endsAt:string|null;deletedAt:string|null;restoreUntil:string|null;restorable:boolean};
export type CalendarState={ready:boolean;manage:boolean;archive?:boolean;events:OfficeActivity[];upcoming?:OfficeActivity[];deleted?:OfficeActivity[];loadedAt?:string;message:string};
export function activityDefaults(date:string):ActivityValues{return {title:'',type:'Other',date,time:'09:00',endDate:'',endTime:'',location:'',organizer:'',description:''};}
/** datetime-local values are always Manila wall time, independent of browser timezone. */
export function activityPayload(v:ActivityValues){return {title:v.title,type:v.type,startsAt:`${v.date}T${v.time}:00+08:00`,endsAt:v.endDate?`${v.endDate}T${v.endTime}:00+08:00`:null,location:v.location||null,organizer:v.organizer||null,description:v.description||null};}
