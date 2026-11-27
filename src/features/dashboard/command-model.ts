import type { Availability, CategoryPoint, TrendPoint } from "./model";

export type ProgramOverview = {program:"TUPAD"|"SPES";applicants:number|null;beneficiaries:number|null;completed?:number|null};
export type CommandMetrics = {programs:ProgramOverview[];categories:Availability<readonly CategoryPoint[]>};
export type ApplicantSeries = {trends:Availability<readonly TrendPoint[]>;tupadThisMonth:number|null;programs:string[]};
export type {OfficeActivity,CalendarState} from "./calendar-model";
