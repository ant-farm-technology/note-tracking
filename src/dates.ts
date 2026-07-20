/** Local-date helpers. NEVER use toISOString for date keys (timezone shifts). */

/** "YYYY-MM-DD" from LOCAL date parts. */
export function dateKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Today as "YYYY-MM-DD" (local). */
export function todayKey(): string {
  return dateKey(new Date());
}

/** Today + `days` as "YYYY-MM-DD" (local). */
export function addDaysKey(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dateKey(d);
}
