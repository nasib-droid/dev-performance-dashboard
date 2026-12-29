import { and, gte, lte, eq, isNotNull, asc, desc, inArray, count } from "drizzle-orm";
import { db } from "@/db";
import { deliveredTasks, codeAudits, auditTasks, quarterTargets, bugRateTargets, cardMoves, daysOff } from "@/db/schema";
import {
  getCurrentQuarterRange,
  parseDateRange,
  formatRangeLabel,
  weekStart,
  weeksElapsedInRange,
  toDateStr,
  quarterKey,
  quarterLabel,
  quarterDays,
  dayNumberSince,
  untilToday,
  daysAgo,
} from "@/lib/quarter";
import { bugCaps, TASK_SIZES, taskSize } from "@/lib/targets";
import { BreakdownTable } from "@/components/BreakdownTable";
import { CycleTimeTable } from "@/components/CycleTimeTable";
import { QuarterComparison } from "@/components/QuarterComparison";
import { NeedsAttention } from "@/components/NeedsAttention";
import { cardCreatedAt, cycleTime, type Move } from "@/lib/cycle";
import { summarize, formatRate } from "@/lib/stats";
import { VolumeChart } from "@/components/VolumeChart";
import { AuditsChart, type AuditPoint } from "@/components/AuditsChart";
import { DeliveryQualityTable } from "@/components/DeliveryQualityTable";
import { TALK_BELOW, summarizeScores, totalScore } from "@/lib/quality";
import { availableDays, projectPace } from "@/lib/daysoff";
import { CapBar } from "@/components/CapBar";
import { SyncButton } from "@/components/SyncButton";
import { SeverityDropdown } from "@/components/SeverityDropdown";
import { DeliveredDateEditor } from "@/components/DeliveredDateEditor";
import { DateRangeForm } from "@/components/DateRangeForm";
import { CausedByPicker } from "@/components/CausedByPicker";
import { NotABugButton } from "@/components/NotABugButton";
import { IndividualTargets } from "@/components/IndividualTargets";
import { BugRateTargets } from "@/components/BugRateTargets";

export const dynamic = "force-dynamic";

// A reviewed ticket's scores, or null when it wasn't scored.
const scoreOf = (c: { understanding: number | null; buildQuality: number | null; scopeThinking: number | null }) =>
  c.understanding != null && c.buildQuality != null && c.scopeThinking != null
    ? { understanding: c.understanding, buildQuality: c.buildQuality, scopeThinking: c.scopeThinking }
    : null;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const { start, end } = parseDateRange(params);
  const startStr = toDateStr(start);
  const endStr = toDateStr(end);
  const label = formatRangeLabel(start, end);

  const DAY_MS = 86_400_000;
  const quarter = getCurrentQuarterRange(start);
  const previousQuarter = getCurrentQuarterRange(new Date(quarter.start.getTime() - DAY_MS));
  const targetQuarter = quarterKey(start);
  const targetQuarterLabel = quarterLabel(targetQuarter);
  const prevQuarterKey = quarterKey(previousQuarter.start);
  const inRange = (col: typeof deliveredTasks.deliveredAt) => and(gte(col, startStr), lte(col, endStr));

  // Everything in one round trip: neon-http sends a batch as a single request.
  const [tasksInRange, auditsInRange, causeOptions, allTargetRows, bugTargetRows, quarterTasks, moves, auditTickets, bugsCausedBy, offs] =
    await db.batch([
      db.select().from(deliveredTasks).where(inRange(deliveredTasks.deliveredAt)),
      db
        .select()
        .from(codeAudits)
        .where(and(gte(codeAudits.auditDate, startStr), lte(codeAudits.auditDate, endStr)))
        .orderBy(asc(codeAudits.auditDate)),
      db
        .select({
          id: deliveredTasks.id,
          name: deliveredTasks.name,
          assignee: deliveredTasks.assignee,
          deliveredAt: deliveredTasks.deliveredAt,
        })
        .from(deliveredTasks)
        .orderBy(desc(deliveredTasks.deliveredAt)),
      db.select().from(quarterTargets).where(inArray(quarterTargets.quarter, [targetQuarter, prevQuarterKey])),
      db.select().from(bugRateTargets).where(eq(bugRateTargets.quarter, targetQuarter)),
      db
        .select()
        .from(deliveredTasks)
        .where(
          and(
            gte(deliveredTasks.deliveredAt, toDateStr(previousQuarter.start)),
            lte(deliveredTasks.deliveredAt, toDateStr(quarter.end))
          )
        ),
      // Trello moves of the cards delivered in this period, for cycle time.
      db
        .select({
          cardId: cardMoves.trelloCardId,
          fromList: cardMoves.fromList,
          toList: cardMoves.toList,
          toListId: cardMoves.toListId,
          movedAt: cardMoves.movedAt,
        })
        .from(cardMoves)
        .innerJoin(deliveredTasks, eq(cardMoves.trelloCardId, deliveredTasks.trelloCardId))
        .where(inRange(deliveredTasks.deliveredAt)),
      // Every ticket ever reviewed in a code audit (a few per week, so small). Name and developer as at
      // the audit; deliveredId once the card has been delivered and synced (often reviewed while in QA).
      db
        .select({
          card: auditTasks,
          auditDate: codeAudits.auditDate,
          name: auditTasks.cardName,
          developer: auditTasks.developer,
          deliveredId: deliveredTasks.id,
        })
        .from(auditTasks)
        .innerJoin(codeAudits, eq(auditTasks.auditId, codeAudits.id))
        .leftJoin(deliveredTasks, eq(auditTasks.trelloCardId, deliveredTasks.trelloCardId)),
      // How many bugs each task caused, from the "Caused by" links.
      db
        .select({ taskId: deliveredTasks.causedByTaskId, bugs: count() })
        .from(deliveredTasks)
        .where(and(eq(deliveredTasks.isBug, true), isNotNull(deliveredTasks.causedByTaskId)))
        .groupBy(deliveredTasks.causedByTaskId),
      db.select().from(daysOff),
    ]);
  const unclassifiedBugs = tasksInRange
    .filter((t) => t.isBug && !t.severity)
    .sort((a, b) => a.deliveredAt.localeCompare(b.deliveredAt));
  const classifiedBugs = tasksInRange
    .filter((t) => t.isBug && t.severity)
    .sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt));
  const targetRows = allTargetRows.filter((r) => r.quarter === targetQuarter);

  // Pace: current speed projected to the quarter's end. Only for the whole current quarter,
  // and only from day 14, before that a single big task swings the projection wildly.
  const daysInQuarter = quarterDays(start);
  const elapsedDays = dayNumberSince(quarter.start);
  const isWholeQuarter = startStr === toDateStr(quarter.start) && endStr === toDateStr(quarter.end);
  const isCurrentQuarter = elapsedDays >= 1 && elapsedDays <= daysInQuarter;
  const showPace = isWholeQuarter && isCurrentQuarter && elapsedDays >= 14;
  const pace = (points: number, assignee?: string) =>
    showPace ? projectPace(points, offs, quarter.start, quarter.end, untilToday(quarter.end), assignee) : null;

  // Volume: weekly points stacked by assignee
  const assignees = [...new Set(tasksInRange.map((t) => t.assignee))].sort();
  const weeks = weeksElapsedInRange(start, end);
  const byWeek = new Map<string, Record<string, number>>();
  for (const w of weeks) byWeek.set(w, {});
  for (const t of tasksInRange) {
    const w = weekStart(t.deliveredAt);
    if (!byWeek.has(w)) continue;
    const bucket = byWeek.get(w)!;
    bucket[t.assignee] = (bucket[t.assignee] ?? 0) + (t.points ?? 0);
  }
  const volumeData = weeks.map((w) => ({ week: w, ...byWeek.get(w) }));
  const rangeTotal = tasksInRange.reduce((sum, t) => sum + (t.points ?? 0), 0);
  const pointsByAssignee = new Map<string, number>();
  for (const t of tasksInRange) {
    pointsByAssignee.set(t.assignee, (pointsByAssignee.get(t.assignee) ?? 0) + (t.points ?? 0));
  }
  const targetByAssignee = new Map(targetRows.map((r) => [r.assignee, r.target]));
  const knownAssignees = [...new Set(causeOptions.map((t) => t.assignee))].filter((a) => a !== "Unassigned").sort();
  // Working days (Mon–Fri) in the selected period that have happened so far, minus public holidays
  // and, per developer, their own leave.
  const workingDaysFor = (assignee?: string) => availableDays(offs, start, untilToday(end), assignee);
  const rangeWorkingDays = workingDaysFor();
  const perDay = (points: number, assignee?: string) => {
    const days = workingDaysFor(assignee);
    return days > 0 ? points / days : null;
  };
  const targetTableRows = knownAssignees.map((assignee) => ({
    assignee,
    points: pointsByAssignee.get(assignee) ?? 0,
    target: targetByAssignee.get(assignee) ?? null,
    pace: pace(pointsByAssignee.get(assignee) ?? 0, assignee),
    perDay: perDay(pointsByAssignee.get(assignee) ?? 0, assignee),
  }));
  const teamPace = pace(rangeTotal);
  const teamPerDay = perDay(rangeTotal);
  const teamTarget = targetRows.reduce((sum, r) => sum + r.target, 0);
  const weeklyTarget = teamTarget > 0 ? Math.round((teamTarget * 7) / quarterDays(start)) : null;
  const volumeTasks = tasksInRange.map((t) => ({
    id: t.id,
    name: t.name,
    assignee: t.assignee,
    points: t.points,
    deliveredAt: t.deliveredAt,
    week: weekStart(t.deliveredAt),
  }));

  const developers = [...knownAssignees, ...(assignees.includes("Unassigned") ? ["Unassigned"] : [])];
  const segmented = (tasks: typeof tasksInRange, segment: (t: (typeof tasksInRange)[number]) => string) =>
    tasks.map((t) => ({
      id: t.id,
      name: t.name,
      assignee: t.assignee,
      points: t.points,
      deliveredAt: t.deliveredAt,
      segment: segment(t),
    }));

  const sizeTasks = segmented(tasksInRange, (t) => taskSize(t.points));
  const sizeColumns = [
    ...TASK_SIZES.map((s) => ({
      key: s.label,
      label: s.label,
      hint: s.range,
      pill: s.label === "Major" ? "pill-blue" : s.label === "Medium" ? "pill-green" : "pill-default",
    })),
    { key: "Unpointed", label: "No points", pill: "pill-orange" },
  ];

  const bugsInRange = tasksInRange.filter((t) => t.isBug);
  const bugTasks = segmented(bugsInRange, (t) => t.severity ?? "Unclassified");
  const bugDevelopers = developers.filter((d) => d !== "Unassigned" || bugTasks.some((t) => t.assignee === d));
  const bugColumns = [
    { key: "High", label: "High", pill: "pill-red" },
    { key: "Medium", label: "Medium", pill: "pill-orange" },
    { key: "Low", label: "Low", pill: "pill-default" },
    { key: "Unclassified", label: "Unclassified", pill: "pill-default" },
  ];

  const caps = bugCaps(targetQuarter);
  const bugCounts = { High: 0, Medium: 0, Low: 0 };
  for (const t of bugsInRange) {
    if (t.severity && t.severity in bugCounts) bugCounts[t.severity as keyof typeof bugCounts]++;
  }
  const bugRateRows = knownAssignees.map((name) => ({
    name,
    rate: summarize(tasksInRange.filter((t) => t.assignee === name)).bugRate,
    target: bugTargetRows.find((r) => r.assignee === name)?.maxRate ?? null,
  }));
  const teamBugRate = summarize(tasksInRange).bugRate;

  const DELIVERED = "__delivered__";
  const movesByCard = new Map<string, Move[]>();
  for (const m of moves) {
    const list = movesByCard.get(m.cardId) ?? [];
    list.push({
      fromList: m.fromList,
      toList: m.toListId === process.env.TRELLO_DELIVERED_LIST_ID ? DELIVERED : m.toList,
      movedAt: m.movedAt,
    });
    movesByCard.set(m.cardId, list);
  }
  const cycleRows = tasksInRange.map((t) => {
    const c = cycleTime(movesByCard.get(t.trelloCardId) ?? [], DELIVERED, cardCreatedAt(t.trelloCardId));
    return { assignee: t.assignee, size: taskSize(t.points), building: c?.building ?? null, qa: c?.qa ?? null };
  });

  const inQuarter = (t: { deliveredAt: string }, q: { start: Date; end: Date }) =>
    t.deliveredAt >= toDateStr(q.start) && t.deliveredAt <= toDateStr(q.end);
  const currentTasks = quarterTasks.filter((t) => inQuarter(t, quarter));
  const previousTasks = quarterTasks.filter((t) => inQuarter(t, previousQuarter));
  const targetFor = (q: string, name?: string) => {
    const rows = allTargetRows.filter((r) => r.quarter === q && (name === undefined || r.assignee === name));
    return rows.length ? rows.reduce((sum, r) => sum + r.target, 0) : null;
  };
  const daysIn = (q: { start: Date; end: Date }, name?: string) => availableDays(offs, q.start, untilToday(q.end), name);
  const currentDays = daysIn(quarter);
  const previousDays = daysIn(previousQuarter);
  // Average Delivery Quality Score (out of 9) for the scored tickets reviewed in quarter q.
  const qualityIn = (q: { start: Date; end: Date }, name?: string) =>
    summarizeScores(
      auditTickets
        .filter((r) => r.auditDate >= toDateStr(q.start) && r.auditDate <= toDateStr(q.end))
        .filter((r) => name === undefined || r.developer === name)
        .flatMap((r) => scoreOf(r.card) ?? [])
    ).total;
  const withQuality = (tasks: typeof currentTasks, days: number, q: { start: Date; end: Date }, name?: string) => ({
    ...summarize(tasks, days),
    quality: qualityIn(q, name),
  });
  const comparisonLines = [
    ...knownAssignees.map((name) => ({
      name,
      current: withQuality(currentTasks.filter((t) => t.assignee === name), daysIn(quarter, name), quarter, name),
      previous: withQuality(previousTasks.filter((t) => t.assignee === name), daysIn(previousQuarter, name), previousQuarter, name),
      target: targetFor(targetQuarter, name),
      previousTarget: targetFor(prevQuarterKey, name),
    })),
    {
      name: "Team",
      current: withQuality(currentTasks, currentDays, quarter),
      previous: withQuality(previousTasks, previousDays, previousQuarter),
      target: targetFor(targetQuarter),
      previousTarget: targetFor(prevQuarterKey),
    },
  ];

  const attention: { label: string; singular: string; tasks: { id: number; name: string }[] }[] = [
    { label: "tasks without points", singular: "task without points", tasks: tasksInRange.filter((t) => t.points == null) },
    {
      label: "cards without a developer name",
      singular: "card without a developer name",
      tasks: tasksInRange.filter((t) => t.assignee === "Unassigned"),
    },
    { label: "bugs without a severity", singular: "bug without a severity", tasks: unclassifiedBugs },
  ];

  // Best practices chart and Delivery Quality Score, both from the code audits and the tickets reviewed in them.
  const reviewedInRange = auditTickets.filter((r) => r.auditDate >= startStr && r.auditDate <= endStr);
  const lastReviewed = new Map<string, string>();
  for (const r of auditTickets) {
    if (r.card.understanding == null) continue;
    if (r.auditDate > (lastReviewed.get(r.developer) ?? "")) lastReviewed.set(r.developer, r.auditDate);
  }

  const auditsData: AuditPoint[] = auditsInRange.map((a) => ({
    id: a.id,
    date: a.auditDate,
    major: a.majorCount,
    minor: a.minorCount,
    notes: a.notes,
    tasks: reviewedInRange
      .filter((r) => r.card.auditId === a.id)
      .map((r) => {
        const score = scoreOf(r.card);
        return { name: r.name, assignee: r.developer, note: score ? `${totalScore(score)} / 9` : "Not scored" };
      }),
  }));
  const scored = reviewedInRange.flatMap((r) => {
    const score = scoreOf(r.card);
    return score ? [{ developer: r.developer, card: score }] : [];
  });

  const qualityDevelopers = [
    ...knownAssignees,
    ...new Set(scored.map((s) => s.developer).filter((d) => !knownAssignees.includes(d))),
  ];
  // Review coverage: of the Major tasks delivered in this period, how many were looked at in any audit.
  const reviewedCardIds = new Set(auditTickets.map((r) => r.card.trelloCardId));
  const majorTasks = tasksInRange.filter((t) => taskSize(t.points) === "Major");
  const qualityRows = qualityDevelopers.map((name) => {
    const major = majorTasks.filter((t) => t.assignee === name);
    return {
      name,
      cards: scored.filter((s) => s.developer === name).map((s) => s.card),
      lastReviewed: lastReviewed.get(name) ?? null,
      majorDelivered: major.length,
      majorReviewed: major.filter((t) => reviewedCardIds.has(t.trelloCardId)).length,
    };
  });

  // Does the score predict bugs? All scored tickets ever, split by whether a bug was traced back to them.
  const bugsByTask = new Map(bugsCausedBy.map((b) => [b.taskId, b.bugs]));
  const scoredEver = auditTickets.flatMap((r) => {
    const score = scoreOf(r.card);
    return score ? [{ ...score, causedBugs: r.deliveredId != null && (bugsByTask.get(r.deliveredId) ?? 0) > 0 }] : [];
  });
  const withBugs = summarizeScores(scoredEver.filter((t) => t.causedBugs));
  const withoutBugs = summarizeScores(scoredEver.filter((t) => !t.causedBugs));
  const lowScores = scored.filter((s) => totalScore(s.card) < TALK_BELOW).length;

  // Who has delivered in the last 3 weeks but hasn't had a scored review in that time.
  const REVIEW_GAP_DAYS = 21;
  const since = daysAgo(REVIEW_GAP_DAYS);
  const reviewGaps = knownAssignees
    .filter((name) => causeOptions.some((t) => t.assignee === name && t.deliveredAt >= since))
    .filter((name) => (lastReviewed.get(name) ?? "") < since)
    .map((name, i) => ({
      id: -1 - i,
      name: lastReviewed.has(name) ? `${name}: last scored review ${lastReviewed.get(name)}` : `${name}: never had a scored review`,
    }));
  const lowScoreTickets = reviewedInRange.flatMap((r) => {
    const score = scoreOf(r.card);
    return score && totalScore(score) < TALK_BELOW
      ? [{ id: r.card.id, name: `${r.name} (${totalScore(score)} / 9, reviewed ${r.auditDate})` }]
      : [];
  });
  attention.push(
    { label: "developers not reviewed in 3+ weeks", singular: "developer not reviewed in 3+ weeks", tasks: reviewGaps },
    { label: "tickets scored below 6", singular: "ticket scored below 6", tasks: lowScoreTickets }
  );

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title-main">Dev Performance Dashboard</h1>
          <p className="breadcrumb">{label}</p>
          <NeedsAttention groups={attention} />
        </div>
        <SyncButton />
      </div>

      <div className="card mb-6">
        <DateRangeForm from={startStr} to={endStr} />
      </div>

      {/* Stat tile — flagged gap: Luma has no dedicated dashboard stat-tile component,
          so this is composed from the standard card surface + page-title-main / overline
          typography (interim treatment agreed with Andrew, proposed token 1a-stat-tile). */}
      <div className="card mb-6" style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: ".75rem" }}>
        <span className="overline">Points delivered</span>
        <span className="page-title-main">{rangeTotal}</span>
        <span className="body-small">
          {teamTarget > 0
            ? `/ ${teamTarget} pts ${targetQuarterLabel} target · ${weeklyTarget} pts a week`
            : `No ${targetQuarterLabel} targets set yet. Add them under Volume.`}
        </span>
        {teamPerDay != null && <span className="body-small">· {teamPerDay.toFixed(1)} pts / working day</span>}
        {teamPace != null && (
          <span
            className="body-small"
            style={{ color: teamTarget === 0 || teamPace >= teamTarget ? "var(--evergreen-70)" : "var(--ember-60)" }}
          >
            · on pace for {teamPace} pts
          </span>
        )}
        {rangeWorkingDays > 0 && (
          <p className="body-small" style={{ flexBasis: "100%", color: "var(--sand-40)", fontSize: "var(--font-size-xxs)" }}>
            Points per working day uses {rangeWorkingDays} working {rangeWorkingDays === 1 ? "day" : "days"}{" "}in this
            period so far: Monday to Friday, minus public holidays. Each developer&rsquo;s own figures also leave out
            their leave. <a href="/days-off" style={{ textDecoration: "underline" }}>Log leave and holidays</a>
          </p>
        )}
      </div>

      <section className="card mb-6">
        <h2 className="heading-3 mb-4">Volume</h2>
        <VolumeChart data={volumeData} assignees={assignees} tasks={volumeTasks} weeklyTarget={weeklyTarget} />
        <div className="mt-6" style={{ borderTop: "1px solid var(--sand-20)", paddingTop: "1rem" }}>
          <p className="input-label mb-1" style={{ fontSize: "var(--font-size-sm)" }}>
            {targetQuarterLabel} targets: points delivered in the selected period
          </p>
          <p className="body-small mb-2">
            {showPace
              ? "On pace for: where you'll finish the quarter if you keep your current speed."
              : isWholeQuarter && isCurrentQuarter
                ? "Pace appears from day 14 of the quarter, once there's enough work to project from."
                : "Pace shows when the whole current quarter is selected."}
          </p>
          <IndividualTargets rows={targetTableRows} quarter={targetQuarter} />
        </div>
      </section>

      <section className="card mb-6">
        <h2 className="heading-3 mb-1">Quarter over quarter</h2>
        <p className="body-small mb-4">
          {targetQuarterLabel}
          {isCurrentQuarter ? " so far" : ""} compared with the whole of {quarterLabel(prevQuarterKey)}, per developer.
        </p>
        <QuarterComparison
          lines={comparisonLines}
          currentLabel={`${targetQuarterLabel}${isCurrentQuarter ? " so far" : ""}`}
          previousLabel={quarterLabel(prevQuarterKey)}
          currentDays={currentDays}
          previousDays={previousDays}
        />
      </section>

      <section className="card mb-6">
        <h2 className="heading-3 mb-1">Tasks by size</h2>
        <p className="body-small mb-4">Delivered tasks per developer, grouped by story points.</p>
        <BreakdownTable columns={sizeColumns} developers={developers} tasks={sizeTasks} noun="tasks" segmentLabel="Size" />
      </section>

      <section className="card mb-6">
        <h2 className="heading-3 mb-1">Cycle time</h2>
        <p className="body-small mb-2">
          How many working days (weekends excluded) a task typically spent In Progress, for tasks delivered in this
          period, split by task size. &ldquo;Typical&rdquo; is the middle value, so one unusually long task
          doesn&rsquo;t skew it. Waiting for QA is typical time spent In QA, which isn&rsquo;t on the developer.
        </p>
        <p className="body-small mb-4">
          &ldquo;27 of 33 tasks&rdquo; means 27 tasks had Trello history to measure. The rest skipped the In Progress
          column (for example Spec&rsquo;d straight to QA) or were created straight into Delivered. Points measure
          scope, not time, so use this for planning, not for judging single tasks.
        </p>
        <CycleTimeTable developers={developers} rows={cycleRows} />
      </section>

      <section className="card mb-6">
        <h2 className="heading-3 mb-1">Quality: bugs delivered</h2>
        <p className="body-small mb-4">
          Quality is measured by bugs. Every bug delivered in this period counts against its severity cap. Lower is better.
        </p>
        <div className="mb-4" style={{ display: "flex", alignItems: "baseline", gap: ".75rem", flexWrap: "wrap" }}>
          <span className="page-title-main">{bugsInRange.length}</span>
          <span className="body-small">{bugsInRange.length === 1 ? "bug" : "bugs"} in this period</span>
          {unclassifiedBugs.length > 0 && (
            <span className="pill pill-orange">{unclassifiedBugs.length} still need a severity</span>
          )}
        </div>
        {/* Cap tracker — Luma has no meter/progress-bar primitive anywhere in the guide,
            so caps are shown as a label + semantic pill (pill-green / pill-red) instead
            of inventing a bar visual (proposed token 1a-quota-row). */}
        <div className="mb-6">
          {[
            { label: "High severity", count: bugCounts.High, cap: caps.High },
            { label: "Medium severity", count: bugCounts.Medium, cap: caps.Medium },
            { label: "Low severity", count: bugCounts.Low, cap: caps.Low },
          ].map((row, i) => (
            <div key={row.label} style={i < 2 ? { borderBottom: "1px solid var(--sand-20)" } : undefined}>
              <CapBar label={row.label} count={row.count} cap={row.cap} />
            </div>
          ))}
        </div>
        <p className="input-label mb-2" style={{ fontSize: "var(--font-size-sm)" }}>
          Bugs by developer, from the Fixed by name on each bug
        </p>
        <BreakdownTable columns={bugColumns} developers={bugDevelopers} tasks={bugTasks} noun="bugs" segmentLabel="Severity" />
        <div className="mt-6" style={{ borderTop: "1px solid var(--sand-20)", paddingTop: "1rem" }}>
          <p className="input-label mb-1" style={{ fontSize: "var(--font-size-sm)" }}>
            {targetQuarterLabel} bug targets: bugs per 100 points delivered
          </p>
          <p className="body-small mb-2">
            Compares bugs with how much each person delivered, so someone who delivers more isn&rsquo;t penalised for
            it. The target is the most you aim for, so green means at or under it. Team: {formatRate(teamBugRate)}.
          </p>
          <BugRateTargets rows={bugRateRows} quarter={targetQuarter} />
        </div>
      </section>

      <section className="card mb-6">
        <h2 className="heading-3 mb-1">Delivery quality score</h2>
        <p className="body-small mb-4">
          From the tickets scored in the weekly code audits in this period: understanding, build quality and scope
          thinking, each scored 1 to 3, out of 9. An average below {TALK_BELOW} means a talk about what is getting in
          the way, not a penalty.{" "}
          <a href="/audits" style={{ textDecoration: "underline" }}>
            Log or view audits
          </a>
          {lowScores > 0 ? ` · ${lowScores} ticket${lowScores === 1 ? "" : "s"} scored below ${TALK_BELOW}.` : ""}
        </p>
        <DeliveryQualityTable rows={qualityRows} />
        <p className="body-small mt-3">
          Major tasks reviewed: of the Major tasks (8+ points) delivered in this period, how many were looked at in a
          code audit. Reviews should focus on larger tasks.
        </p>
        {scoredEver.length > 0 && (
          <p className="body-small mt-2">
            <strong style={{ fontWeight: "var(--weight-medium)", color: "var(--sand-70)" }}>Score against bugs:</strong>{" "}
            {withBugs.reviewed} of {scoredEver.length} scored {scoredEver.length === 1 ? "ticket has" : "tickets have"} a
            bug traced back to {withBugs.reviewed === 1 ? "it" : "them"} through &ldquo;Caused by&rdquo;.
            {withBugs.reviewed > 0 && withoutBugs.reviewed > 0
              ? ` Average score ${formatRate(withBugs.total)} / 9 (scope thinking ${formatRate(withBugs.scopeThinking)}) for those, against ${formatRate(withoutBugs.total)} / 9 (scope thinking ${formatRate(withoutBugs.scopeThinking)}) for tickets without bugs. If the gap is small, the scorecard isn't predicting bugs yet.`
              : " Once some scored tickets have bugs linked and some don't, this compares their scores."}
          </p>
        )}
      </section>

      <section className="card mb-6">
        <h2 className="heading-3 mb-1">Best practices (code audits)</h2>
        <p className="body-small mb-4">
          Major and Minor bad practices per audit. Click a bar to see the tickets reviewed.
        </p>
        {auditsData.length > 0 ? (
          <AuditsChart data={auditsData} />
        ) : (
          <div className="empty-state">
            <svg className="empty-icon" viewBox="0 0 48 48" fill="none">
              <rect x="6" y="8" width="36" height="32" rx="4" stroke="currentColor" strokeWidth="1.8" />
              <path d="M6 18h36" stroke="currentColor" strokeWidth="1.8" />
              <path d="M16 10v4M32 10v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <div className="empty-title">No audits logged in this period</div>
            <div className="empty-desc">Log one from the Audits page to see it charted here.</div>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="heading-3 mb-4">Unclassified bugs</h2>
        <p className="body-small mb-4">Delivered in the selected period.</p>
        {unclassifiedBugs.length === 0 ? (
          <div className="empty-state">
            <svg className="empty-icon" viewBox="0 0 48 48" fill="none">
              <path d="M18 20l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            <div className="empty-title">Nothing to classify</div>
            <div className="empty-desc">Every delivered bug has a severity set.</div>
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Card</th>
                  <th>Fixed by</th>
                  <th>Delivered</th>
                  <th>Caused by</th>
                  <th>Severity</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {unclassifiedBugs.map((t) => (
                  <tr key={t.id}>
                    <td style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>{t.name}</td>
                    <td>{t.assignee}</td>
                    <td>
                      <DeliveredDateEditor taskId={t.id} deliveredAt={t.deliveredAt} />
                    </td>
                    <td>
                      <CausedByPicker taskId={t.id} causedByTaskId={t.causedByTaskId} options={causeOptions} />
                    </td>
                    <td>
                      <SeverityDropdown taskId={t.id} />
                    </td>
                    <td>
                      <NotABugButton taskId={t.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card mt-6">
        <h2 className="heading-3 mb-4">Classified bugs</h2>
        <p className="body-small mb-4">Delivered in the selected period.</p>
        {classifiedBugs.length === 0 ? (
          <div className="empty-state">
            <svg className="empty-icon" viewBox="0 0 48 48" fill="none">
              <path d="M18 20l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            <div className="empty-title">No bugs classified yet</div>
            <div className="empty-desc">Set a severity in Unclassified Bugs and it&rsquo;ll show up here.</div>
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Card</th>
                  <th>Fixed by</th>
                  <th>Delivered</th>
                  <th>Caused by</th>
                  <th>Severity</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {classifiedBugs.map((t) => (
                  <tr key={t.id}>
                    <td style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>{t.name}</td>
                    <td>{t.assignee}</td>
                    <td>{t.deliveredAt}</td>
                    <td>
                      <CausedByPicker taskId={t.id} causedByTaskId={t.causedByTaskId} options={causeOptions} />
                    </td>
                    <td>
                      <span
                        className={`pill pill-sm ${t.severity === "High" ? "pill-red" : t.severity === "Medium" ? "pill-orange" : "pill-default"}`}
                      >
                        {t.severity}
                      </span>
                    </td>
                    <td>
                      <NotABugButton taskId={t.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
