import { and, asc, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { codeAudits, deliveredTasks, quarterTargets } from "@/db/schema";
import { getCurrentQuarterRange, quarterKey, toDateStr } from "@/lib/quarter";
import { summarize } from "@/lib/stats";
import { bugCaps } from "@/lib/targets";

const months = (start: Date) =>
  [0, 1, 2].map((i) => toDateStr(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1))).slice(0, 7));

// What the Hotsourced hub shows for Tech: this quarter and the last, so late corrections still reach it.
// Everyone in the company can open the hub, so this returns team totals only: never add developer names,
// per-developer figures, ticket names or audit notes here.
export async function hubMetrics() {
  const current = getCurrentQuarterRange();
  const previous = getCurrentQuarterRange(new Date(current.start.getTime() - 86_400_000));
  const from = toDateStr(previous.start);
  const to = toDateStr(current.end);
  const today = toDateStr(new Date());

  const [tasks, audits, targets] = await db.batch([
    db
      .select({
        points: deliveredTasks.points,
        isBug: deliveredTasks.isBug,
        severity: deliveredTasks.severity,
        date: deliveredTasks.deliveredAt,
      })
      .from(deliveredTasks)
      .where(and(gte(deliveredTasks.deliveredAt, from), lte(deliveredTasks.deliveredAt, to))),
    db
      .select({ date: codeAudits.auditDate, major: codeAudits.majorCount, minor: codeAudits.minorCount })
      .from(codeAudits)
      .where(and(gte(codeAudits.auditDate, from), lte(codeAudits.auditDate, to)))
      .orderBy(asc(codeAudits.auditDate)),
    db
      .select({ quarter: quarterTargets.quarter, target: quarterTargets.target })
      .from(quarterTargets)
      .where(inArray(quarterTargets.quarter, [quarterKey(previous.start), quarterKey(current.start)])),
  ]);

  const quarters = [previous, current].map(({ start, end }) => {
    const quarter = quarterKey(start);
    const within = (r: { date: string }) => r.date >= toDateStr(start) && r.date <= toDateStr(end);
    const done = tasks.filter(within);
    const total = summarize(done);
    const bugsOf = (severity: string | null) => done.filter((t) => t.isBug && t.severity === severity).length;
    return {
      quarter,
      storyPoints: total.points,
      storyPointsTarget: targets.filter((t) => t.quarter === quarter).reduce((sum, t) => sum + t.target, 0) || null,
      tasks: total.tasks,
      bugs: total.bugs,
      bugsPer100Points: total.bugRate == null ? null : Math.round(total.bugRate * 10) / 10,
      bugsBySeverity: { high: bugsOf("High"), medium: bugsOf("Medium"), low: bugsOf("Low"), unclassified: bugsOf(null) },
      bugLimits: bugCaps(quarter),
      months: months(start)
        .filter((m) => m <= today.slice(0, 7))
        .map((month) => {
          const inMonth = audits.filter((a) => a.date.startsWith(month));
          return {
            month,
            storyPoints: summarize(done.filter((t) => t.date.startsWith(month))).points,
            audits: inMonth.length,
            // null, not 0, when no audit was held: "no issues found" and "didn't look" are different.
            majorIssues: inMonth.length ? inMonth.reduce((sum, a) => sum + a.major, 0) : null,
            minorIssues: inMonth.length ? inMonth.reduce((sum, a) => sum + a.minor, 0) : null,
          };
        }),
    };
  });
  return { asOf: new Date().toISOString(), quarters };
}
