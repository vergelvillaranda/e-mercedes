import { z } from "zod";
import { APPLICATION_DECISIONS, TUPAD_CATEGORIES } from "./model";

export const tupadListQuery=z.object({
  directory:z.enum(TUPAD_CATEGORIES),search:z.string().max(120).refine(value=>!/[\u0000-\u001f\u007f]/.test(value)).transform(value=>value.normalize("NFKC").trim().replace(/\s+/g," ")).default(""),
  year:z.number().int().min(1900).max(9999).optional(),batchId:z.uuid().optional(),
  decision:z.enum([...APPLICATION_DECISIONS,"unrecorded"]).optional(),workflowStatus:z.enum(["Pending","Approved","Released","Completed"]).optional(),
  page:z.number().int().min(1).max(10000).default(1),pageSize:z.union([z.literal(10),z.literal(20),z.literal(50)]).default(20),
  sort:z.enum(["fullName","tupadId","year","createdAt","batch","workflow","decision","days","review"]).default("fullName"),direction:z.enum(["asc","desc"]).default("asc"),
}).strict();
export const tupadDetailQuery=z.object({id:z.uuid(),directory:z.enum(TUPAD_CATEGORIES)}).strict();

export function parseTupadDirectoryParams(directory: typeof TUPAD_CATEGORIES[number], params: Record<string,string|string[]|undefined>) {
  const value=(key:string)=>typeof params[key]==="string"?params[key] as string:undefined;
  return tupadListQuery.parse({directory,search:value("search"),year:value("year")?Number(value("year")):undefined,batchId:value("batchId")||undefined,
    decision:value("decision")||undefined,workflowStatus:value("workflowStatus")||undefined,page:value("page")?Number(value("page")):undefined,
    pageSize:value("pageSize")?Number(value("pageSize")):undefined,sort:value("sort"),direction:value("direction")});
}
