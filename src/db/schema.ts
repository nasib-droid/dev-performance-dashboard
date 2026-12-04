import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  date,
  timestamp,
  primaryKey,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const deliveredTasks = pgTable("delivered_tasks", {
  id: serial("id").primaryKey(),
  trelloCardId: text("trello_card_id").notNull().unique(),
  name: text("name").notNull(),
  assignee: text("assignee").notNull(),
  points: integer("points"),
  isBug: boolean("is_bug").notNull().default(false),
  severity: text("severity"),
  deliveredAt: date("delivered_at").notNull(),
  deliveredAtEdited: boolean("delivered_at_edited").notNull().default(false),
  syncedAt: timestamp("synced_at").notNull().defaultNow(),
  // Which other delivered task's work introduced this bug, set manually.
  // No FK constraint (self-reference) — rows are never deleted, so nothing to enforce.
  causedByTaskId: integer("caused_by_task_id"),
});

export const codeAudits = pgTable("code_audits", {
  id: serial("id").primaryKey(),
  auditDate: date("audit_date").notNull(),
  reviewer: text("reviewer"),
  majorCount: integer("major_count").notNull(),
  minorCount: integer("minor_count").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Tickets reviewed in a code audit, each optionally scored for the Delivery Quality Score
// (three checks, 1 to 3, all set or all empty). Keyed on the Trello card, not delivered_tasks, because
// audits usually review cards still in QA; name and developer are kept as at the audit, and the card
// links up with delivered_tasks by trello_card_id once it's delivered and synced.
// ponytail: the old task_id column is still in the table (nullable, unused); drop it once this is deployed.
export const auditTasks = pgTable(
  "audit_tasks",
  {
    id: serial("id").primaryKey(),
    auditId: integer("audit_id").notNull(),
    trelloCardId: text("trello_card_id").notNull(),
    cardName: text("card_name").notNull(),
    developer: text("developer").notNull(),
    reason: text("reason"),
    understanding: integer("understanding"),
    buildQuality: integer("build_quality"),
    scopeThinking: integer("scope_thinking"),
    doneWell: text("done_well"),
    toWorkOn: text("to_work_on"),
  },
  (t) => [
    uniqueIndex("audit_tasks_audit_card_unique").on(t.auditId, t.trelloCardId),
    check("audit_tasks_understanding_check", sql`${t.understanding} between 1 and 3`),
    check("audit_tasks_build_quality_check", sql`${t.buildQuality} between 1 and 3`),
    check("audit_tasks_scope_thinking_check", sql`${t.scopeThinking} between 1 and 3`),
    check(
      "audit_tasks_scored_together_check",
      sql`(${t.understanding} is null) = (${t.buildQuality} is null) and (${t.understanding} is null) = (${t.scopeThinking} is null)`
    ),
  ]
);

// ponytail: legacy single-target table, still read by the build deployed before
// quarter_targets existed. Unused by this code; drop it once this version is live.
export const assigneeTargets = pgTable("assignee_targets", {
  assignee: text("assignee").primaryKey(),
  quarterTarget: integer("quarter_target").notNull(),
});

// Every list-to-list move on the Trello board, kept so history never ages out of
// Trello's 1000-action API window. Source for delivery dates and cycle time.
export const cardMoves = pgTable("card_moves", {
  actionId: text("action_id").primaryKey(),
  trelloCardId: text("trello_card_id").notNull(),
  fromList: text("from_list"),
  toList: text("to_list").notNull(),
  toListId: text("to_list_id").notNull(),
  movedAt: timestamp("moved_at", { withTimezone: true }).notNull(),
});

// Per-developer point target for one quarter, keyed like "2026-Q4", set from the dashboard.
export const quarterTargets = pgTable(
  "quarter_targets",
  {
    assignee: text("assignee").notNull(),
    quarter: text("quarter").notNull(),
    target: integer("target").notNull(),
  },
  (t) => [primaryKey({ columns: [t.assignee, t.quarter] })],
);

// Per-developer bug-rate ceiling for one quarter: most bugs per 100 points delivered.
export const bugRateTargets = pgTable(
  "bug_rate_targets",
  {
    assignee: text("assignee").notNull(),
    quarter: text("quarter").notNull(),
    maxRate: doublePrecision("max_rate").notNull(),
  },
  (t) => [primaryKey({ columns: [t.assignee, t.quarter] })],
);

// Leave and public holidays, so points per working day and pace don't count days nobody could work.
// assignee is a developer, or "Everyone" for a public holiday. Dates are inclusive.
export const daysOff = pgTable("days_off", {
  id: serial("id").primaryKey(),
  assignee: text("assignee").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  note: text("note"),
});
