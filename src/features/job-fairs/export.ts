import type {ExportCell} from '@/features/exports/encode';
import type {JobFairRecord} from './model';
// Ordinary exports deliberately omit workbook classifications and source internals.
export const jobFairExportHeaders:ExportCell[]=['Record ID','Applicant Name','Age (recorded)','Gender (recorded)','Program Year','Record Origin','Duplicate Review','Original Name','Original Age','Original Gender','Audited Correction'];
export function jobFairExportRow(r:JobFairRecord):ExportCell[]{return [r.id,r.fullName,r.age,r.gender,r.programYear,r.origin==='MANUAL'?'Manual':'Historical import',r.needsReview?'Review required':'No flag recorded',r.management?.originalName??r.fullName,r.management?r.management.originalAge:r.age,r.management?r.management.originalGender:r.gender,r.management?.corrected?'Yes':'No'];}
