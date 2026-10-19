/** Display missing values honestly; zero is not missing. No business validation
 * or status/payroll inference belongs in a read-only presentation helper.
 */
export function recordDetailValue(value: string | number | null | undefined) {
  return value === null || value === undefined || (typeof value === "string" && !value.trim())
    ? "Not provided" : String(value);
}
