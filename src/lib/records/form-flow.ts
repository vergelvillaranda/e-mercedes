export type RecordFormStep = {
  id: string; title: string; shortTitle: string; description: string; fields: readonly string[];
};

/** Flow configuration cannot omit fields or duplicate them to bypass a step.
 * Field validity itself remains the responsibility of the original Zod schema. */
export function validFormFlow(fields: readonly string[], steps: readonly RecordFormStep[]) {
  const assigned=steps.flatMap(step=>step.fields);
  return steps.length===4&&steps[3].fields.length===0&&steps.slice(0,3).every(step=>step.fields.length>0)
    &&new Set(steps.map(step=>step.id)).size===4&&new Set(fields).size===fields.length&&new Set(assigned).size===assigned.length
    &&assigned.length===fields.length&&fields.every(name=>assigned.includes(name));
}
export function fieldStep(steps: readonly RecordFormStep[], field: string) {
  return steps.findIndex(step=>step.fields.includes(field));
}
