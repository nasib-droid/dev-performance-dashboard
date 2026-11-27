// Working days net of leave and public holidays. Import-free so scripts/check.mjs can load it.

export const EVERYONE = "Everyone";

type Off = { assignee: string; startDate: string; endDate: string };

const DAY_MS = 86_400_000;
const isWeekday = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
const utc = (s: string) => new Date(`${s}T00:00:00Z`);

// Mon–Fri days in [from, to] the person can work: weekends, their own leave and public holidays
// ("Everyone") removed. With no assignee, only public holidays are removed (used for team rates).
export function availableDays(offs: Off[], from: Date, to: Date, assignee?: string) {
  const off = new Set<number>();
  for (const o of offs) {
    if (o.assignee !== EVERYONE && o.assignee !== assignee) continue;
    const s = Math.max(utc(o.startDate).getTime(), from.getTime());
    const e = Math.min(utc(o.endDate).getTime(), to.getTime());
    for (let t = s; t <= e; t += DAY_MS) if (isWeekday(new Date(t))) off.add(t);
  }
  let n = 0;
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) if (isWeekday(new Date(t)) && !off.has(t)) n++;
  return n;
}

// Where someone finishes the quarter at their current rate: points so far plus their per-working-day
// rate times the working days left (after today), with leave and holidays taken out of both.
export function projectPace(points: number, offs: Off[], quarterStart: Date, quarterEnd: Date, today: Date, assignee?: string) {
  const worked = availableDays(offs, quarterStart, today, assignee);
  if (worked === 0) return null;
  const left = availableDays(offs, new Date(today.getTime() + DAY_MS), quarterEnd, assignee);
  return Math.round(points + (points / worked) * left);
}
