"use server";
import { loadHistoricalTupadDetail } from "./historical.server";
import { requireTupadActionOrigin } from "../persistence/action-origin";
import { sanitizeTupadFailure } from "../persistence/errors";
export async function getHistoricalTupadDetail(input:unknown) {
  try{await requireTupadActionOrigin();return {ok:true as const,data:await loadHistoricalTupadDetail(input)};}
  catch(error){return {ok:false as const,error:sanitizeTupadFailure(error)};}
}
