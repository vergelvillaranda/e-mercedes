import { z } from "zod";
import { APPLICATION_DECISIONS, TUPAD_CATEGORIES } from "./model";

export const tupadListQuery=z.object({
  directory:z.enum(TUPAD_CATEGORIES),search:z.string().max(120).refine(value=>!/[\u0000-\u001f\u007f]/.test(value)).transform(value=>value.normalize("NFKC").trim().replace(/\s+/g," ")).default(""),
  year:z.number().int().min(1900).max(9999).optional(),batchId:z.uuid().optional(),
  decision:z.enum([...APPLICATION_DECISIONS,"unrecorded"]).optional(),workflowStatus:z.enum(["Pending","Approved","Released","Completed"]).optional(),
  page:z.number().int().min(1).max(10000).default(1),pageSize:z.union([z.literal(10),z.literal(20),z.literal(50)]).default(20),
  sort:z.enum(["fullName","tupadId","year","createdAt"]).default("fullName"),direction:z.enum(["asc","desc"]).default("asc"),
}).strict();
export const tupadDetailQuery=z.object({id:z.uuid(),directory:z.enum(TUPAD_CATEGORIES)}).strict();
