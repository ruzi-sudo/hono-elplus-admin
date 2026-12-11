/** Convert an empty select filter to an omitted API field, preserving numeric zero. */
export function statusFilter(value: string | number): number | undefined {
  return value === "" ? undefined : Number(value);
}
