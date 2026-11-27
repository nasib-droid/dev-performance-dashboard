"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { codeAudits, auditTasks, deliveredTasks, quarterTargets, bugRateTargets, daysOff } from "@/db/schema";
import { EVERYONE } from "@/lib/daysoff";
import { KNOWN_ASSIGNEES } from "@/lib/targets";
import { COOKIE_NAME, createSessionCookieValue, isValidSession } from "@/lib/session";
import { revalidatePath } from "next/cache";

const SEVERITIES = ["High", "Medium", "Low"];
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isCount = (v: number) => Number.isInteger(v) && v >= 0;
const isId = (v: number) => Number.isInteger(v) && v > 0;
const sha256 = (s: string) => createHash("sha256").update(s).digest();

function assert(ok: boolean, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

// Server actions are POSTs to whichever page uses them, and the feedback pages are public, so
// the proxy's login check can't be relied on here. Every dashboard action checks the session itself.
async function requireSession() {
  const store = await cookies();
  if (!(await isValidSession(store.get(COOKIE_NAME)?.value))) throw new Error("Not signed in");
}

export async function login(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const expected = process.env.DASHBOARD_PASSWORD;
  if (!expected || !timingSafeEqual(sha256(password), sha256(expected))) {
    redirect("/login?error=1");
  }
  const { value, maxAgeSeconds } = await createSessionCookieValue();
  const store = await cookies();
  store.set(COOKIE_NAME, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: maxAgeSeconds,
    path: "/",
  });
  redirect("/");
}

export async function setSeverity(taskId: number, severity: "High" | "Medium" | "Low") {
  await requireSession();
  assert(isId(taskId) && SEVERITIES.includes(severity), "Invalid severity");
  await db.update(deliveredTasks).set({ severity }).where(eq(deliveredTasks.id, taskId));
  revalidatePath("/");
}

export async function setDeliveredAt(taskId: number, deliveredAt: string) {
  await requireSession();
  assert(isId(taskId) && isDate(deliveredAt), "Invalid date");
  await db
    .update(deliveredTasks)
    .set({ deliveredAt, deliveredAtEdited: true })
    .where(eq(deliveredTasks.id, taskId));
  revalidatePath("/");
}

export async function setCausedBy(taskId: number, causedByTaskId: number | null) {
  await requireSession();
  assert(isId(taskId) && (causedByTaskId === null || (isId(causedByTaskId) && causedByTaskId !== taskId)), "Invalid task");
  await db.update(deliveredTasks).set({ causedByTaskId }).where(eq(deliveredTasks.id, taskId));
  revalidatePath("/");
}

// Sync never re-touches is_bug after insert (only set at insert time), so this sticks permanently.
export async function markNotABug(taskId: number) {
  await requireSession();
  assert(isId(taskId), "Invalid task");
  await db.update(deliveredTasks).set({ isBug: false }).where(eq(deliveredTasks.id, taskId));
  revalidatePath("/");
}

export async function setAssigneeTarget(assignee: string, quarter: string, target: number) {
  await requireSession();
  assert(
    typeof assignee === "string" && assignee.length > 0 && /^\d{4}-Q[1-4]$/.test(quarter) && isCount(target),
    "Invalid target"
  );
  await db
    .insert(quarterTargets)
    .values({ assignee, quarter, target })
    .onConflictDoUpdate({ target: [quarterTargets.assignee, quarterTargets.quarter], set: { target } });
  revalidatePath("/");
}

export async function setBugRateTarget(assignee: string, quarter: string, maxRate: number) {
  await requireSession();
  assert(
    typeof assignee === "string" &&
      assignee.length > 0 &&
      /^\d{4}-Q[1-4]$/.test(quarter) &&
      Number.isFinite(maxRate) &&
      maxRate >= 0 &&
      maxRate <= 100,
    "Invalid bug target"
  );
  await db
    .insert(bugRateTargets)
    .values({ assignee, quarter, maxRate })
    .onConflictDoUpdate({ target: [bugRateTargets.assignee, bugRateTargets.quarter], set: { maxRate } });
  revalidatePath("/");
}

const MAX_TEXT = 2000;
const isScore = (v: number) => v === 1 || v === 2 || v === 3;
const optionalText = (v: FormDataEntryValue | null) => String(v ?? "").trim().slice(0, MAX_TEXT) || null;
const optionalScore = (v: FormDataEntryValue | null) => (v ? Number(v) : null);

export type AuditFormState = { error: string | null };

// Creates an audit, or updates one when the form carries its id. Each picked ticket can carry a
// Delivery Quality scorecard; a ticket is either fully scored (all three checks) or not scored.
export async function saveAudit(formData: FormData): Promise<AuditFormState> {
  await requireSession();
  const id = formData.get("id") ? Number(formData.get("id")) : null;
  const audit = {
    auditDate: String(formData.get("auditDate")),
    reviewer: String(formData.get("reviewer") ?? "").trim().slice(0, 60) || null,
    majorCount: Number(formData.get("majorCount")),
    minorCount: Number(formData.get("minorCount")),
    notes: optionalText(formData.get("notes")),
  };
  if ((id !== null && !isId(id)) || !isDate(audit.auditDate) || !isCount(audit.majorCount) || !isCount(audit.minorCount)) {
    return { error: "Check the date and the Major and Minor counts." };
  }

  const taskIds = [...new Set(formData.getAll("taskId").map(Number))];
  if (!taskIds.every(isId)) return { error: "One of the tickets isn't valid." };
  const tickets = taskIds.map((taskId) => ({
    taskId,
    reason: optionalText(formData.get(`reason-${taskId}`)),
    understanding: optionalScore(formData.get(`understanding-${taskId}`)),
    buildQuality: optionalScore(formData.get(`buildQuality-${taskId}`)),
    scopeThinking: optionalScore(formData.get(`scopeThinking-${taskId}`)),
    doneWell: optionalText(formData.get(`doneWell-${taskId}`)),
    toWorkOn: optionalText(formData.get(`toWorkOn-${taskId}`)),
  }));
  for (const t of tickets) {
    const scores = [t.understanding, t.buildQuality, t.scopeThinking];
    const set = scores.filter((v) => v !== null);
    if (set.length !== 0 && (set.length !== 3 || !set.every(isScore))) {
      return { error: "A scored ticket needs all three checks picked. Leave all three empty to skip scoring it." };
    }
  }
  if (taskIds.length) {
    const found = await db.select({ id: deliveredTasks.id }).from(deliveredTasks).where(inArray(deliveredTasks.id, taskIds));
    if (found.length !== taskIds.length) return { error: "One of the tickets no longer exists." };
  }

  if (id) {
    await db.batch([
      db.update(codeAudits).set(audit).where(eq(codeAudits.id, id)),
      db.delete(auditTasks).where(eq(auditTasks.auditId, id)),
      ...(tickets.length ? [db.insert(auditTasks).values(tickets.map((t) => ({ ...t, auditId: id })))] : []),
    ]);
  } else {
    const [created] = await db.insert(codeAudits).values(audit).returning({ id: codeAudits.id });
    if (tickets.length) await db.insert(auditTasks).values(tickets.map((t) => ({ ...t, auditId: created.id })));
  }
  revalidatePath("/");
  // Editing lives at /audits?edit=ID, so leave it; a new audit stays on the page and the form clears itself.
  if (id) redirect("/audits");
  revalidatePath("/audits");
  return { error: null };
}

export async function deleteAudit(id: number) {
  await requireSession();
  assert(isId(id), "Invalid audit");
  await db.batch([db.delete(auditTasks).where(eq(auditTasks.auditId, id)), db.delete(codeAudits).where(eq(codeAudits.id, id))]);
  revalidatePath("/");
  revalidatePath("/audits");
}

export async function addDaysOff(formData: FormData) {
  await requireSession();
  const assignee = String(formData.get("assignee") ?? "");
  const startDate = String(formData.get("startDate"));
  const endDate = String(formData.get("endDate") || startDate);
  const note = optionalText(formData.get("note"))?.slice(0, 200) ?? null;
  assert(
    (assignee === EVERYONE || KNOWN_ASSIGNEES.includes(assignee)) && isDate(startDate) && isDate(endDate) && endDate >= startDate,
    "Invalid days off"
  );
  await db.insert(daysOff).values({ assignee, startDate, endDate, note });
  revalidatePath("/");
  revalidatePath("/days-off");
}

export async function deleteDaysOff(id: number) {
  await requireSession();
  assert(isId(id), "Invalid entry");
  await db.delete(daysOff).where(eq(daysOff.id, id));
  revalidatePath("/");
  revalidatePath("/days-off");
}
