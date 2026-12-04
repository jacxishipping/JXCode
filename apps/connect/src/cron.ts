/**
 * v2.1b Wren Hosting's scheduler: 5-field cron (minute hour day-of-month month weekday, UTC) with *, lists, ranges
 * and steps, the subset Wren's exports write (and the common rest). Weekday 0 or 7 = Sunday.
 */
export interface CronJob { path: string; schedule: string }
const RANGES: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

function field(spec: string, [lo, hi]: [number, number]): Set<number> | null {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const m = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part.trim());
    if (!m) return null;
    const step = m[4] ? Number(m[4]) : 1;
    let a = lo, b = hi;
    if (m[1] !== "*") { a = Number(m[2]); b = m[3] !== undefined ? Number(m[3]) : m[4] ? hi : a; }
    if (!step || a < lo || b > hi || a > b) return null;
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}
export function parseCron(expr: string): Set<number>[] | null {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const sets = parts.map((p, i) => field(p, RANGES[i]!));
  if (sets.some((s) => !s)) return null;
  const wd = sets[4]!; if (wd.has(7)) wd.add(0);
  return sets as Set<number>[];
}
export function cronMatches(expr: string | Set<number>[], at: Date): boolean {
  const s = typeof expr === "string" ? parseCron(expr) : expr;
  if (!s) return false;
  const [mi, h, dom, mon, dow] = s as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>];
  if (!mi.has(at.getUTCMinutes()) || !h.has(at.getUTCHours()) || !mon.has(at.getUTCMonth() + 1)) return false;
  // Classic cron: when both day fields are restricted, either may match.
  const domAll = dom.size === 31, dowAll = dow.size >= 7;
  const d1 = dom.has(at.getUTCDate()), d2 = dow.has(at.getUTCDay());
  return domAll && dowAll ? true : domAll ? d2 : dowAll ? d1 : d1 || d2;
}
/** The jobs file from an export (wren-crons.json), cleaned: only /api/cron/<name> paths with valid schedules. */
export function cleanJobs(raw: unknown): CronJob[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((j): j is CronJob => !!j && typeof j === "object" && typeof (j as CronJob).path === "string" && typeof (j as CronJob).schedule === "string")
    .filter((j) => /^\/api\/cron\/[A-Za-z0-9_-]+$/.test(j.path) && !!parseCron(j.schedule)).slice(0, 50);
}
