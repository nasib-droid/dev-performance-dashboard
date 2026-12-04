import { desc, gte } from "drizzle-orm";
import { db } from "@/db";
import { auditTasks, codeAudits, deliveredTasks } from "@/db/schema";
import { TALK_BELOW, WALKTHROUGH_QUESTIONS, totalScore } from "@/lib/quality";
import { AuditForm, type AuditDraft, type Ticket } from "@/components/AuditForm";
import { fetchQaCards, parseAssignee } from "@/lib/trello";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteAudit } from "@/lib/actions";
import { PendingLink } from "@/components/Spinner";

export const dynamic = "force-dynamic";

const TICKET_WINDOW_DAYS = 120;

export default async function AuditsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const editId = Number(edit) || null;
  const today = new Date();
  const since = new Date(today.getTime() - TICKET_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);

  const [audits, reviewed, delivered, qa] = await Promise.all([
    db.select().from(codeAudits).orderBy(desc(codeAudits.auditDate), desc(codeAudits.id)),
    db.select().from(auditTasks),
    db
      .select({ id: deliveredTasks.trelloCardId, name: deliveredTasks.name, assignee: deliveredTasks.assignee, deliveredAt: deliveredTasks.deliveredAt })
      .from(deliveredTasks)
      .where(gte(deliveredTasks.deliveredAt, since))
      .orderBy(deliveredTasks.assignee, desc(deliveredTasks.deliveredAt)),
    // Audits usually review cards still in QA, which only Trello knows about.
    fetchQaCards().then(
      (cards) => ({ cards, failed: false }),
      () => ({ cards: [] as Awaited<ReturnType<typeof fetchQaCards>>, failed: true })
    ),
  ]);
  const editingAudit = editId ? audits.find((a) => a.id === editId) : undefined;
  const editingTickets = editingAudit ? reviewed.filter((r) => r.auditId === editingAudit.id) : [];
  const editing: AuditDraft | null = editingAudit ? { ...editingAudit, tickets: editingTickets } : null;

  // In QA first, then recently delivered, then anything the audit being edited already holds.
  const tickets: Ticket[] = [];
  const seen = new Set<string>();
  const add = (t: Ticket) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    tickets.push(t);
  };
  for (const c of qa.cards) add({ id: c.id, name: c.name, assignee: parseAssignee(c.name), status: "in QA", inQa: true });
  for (const d of delivered) add({ id: d.id, name: d.name, assignee: d.assignee, status: `delivered ${d.deliveredAt}`, inQa: false });
  for (const t of editingTickets) {
    add({ id: t.trelloCardId, name: t.cardName, assignee: t.developer, status: "already in this audit", inQa: false });
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="page-title-main mb-1">Code audits</h1>
      <p className="breadcrumb mb-4">
        Log each weekly audit, with or without tickets. Score the tickets you walked through for the Delivery Quality
        Score: three checks, 1 to 3 each, out of 9. Scores are for conversation, not penalty: an average below{" "}
        {TALK_BELOW} means a talk about what is getting in the way.
      </p>
      <details className="body-small mb-6">
        <summary style={{ cursor: "pointer", color: "var(--sand-70)" }}>Walk-through questions (ask on every scored ticket)</summary>
        <ol style={{ margin: ".5rem 0 0", paddingLeft: "1.25rem", listStyle: "decimal", display: "grid", gap: ".25rem" }}>
          {WALKTHROUGH_QUESTIONS.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      </details>

      {qa.failed && (
        <p className="input-error-msg mb-3">Couldn&rsquo;t load the cards in QA from Trello, so only delivered tickets can be picked. Refresh to try again.</p>
      )}
      <AuditForm
        key={editing?.id ?? "new"}
        tickets={tickets}
        editing={editing}
        today={today.toISOString().slice(0, 10)}
      />

      <h2 className="heading-3 mb-4">Audit log</h2>
      {audits.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-title">No audits logged yet</div>
          <div className="empty-desc">Audits you save above will show up here.</div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: ".75rem" }}>
          {audits.map((a) => {
            const items = reviewed.filter((r) => r.auditId === a.id);
            return (
              <div key={a.id} className="card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>
                    {a.auditDate}
                    {a.reviewer && <span className="body-small"> · reviewed by {a.reviewer}</span>}
                  </div>
                  <div className="flex gap-2">
                    <span className={`pill pill-sm ${a.majorCount > 1 ? "pill-red" : "pill-default"}`}>{a.majorCount} major</span>
                    <span className={`pill pill-sm ${a.minorCount > 3 ? "pill-orange" : "pill-default"}`}>{a.minorCount} minor</span>
                  </div>
                </div>
                {a.notes && (
                  <p className="body-small mt-2" style={{ whiteSpace: "pre-line" }}>
                    {a.notes}
                  </p>
                )}
                {items.length > 0 && (
                  <div className="mt-3" style={{ display: "grid", gap: ".5rem" }}>
                    {items.map((c) => {
                      const scored = c.understanding != null && c.buildQuality != null && c.scopeThinking != null;
                      const total = scored ? totalScore({ understanding: c.understanding!, buildQuality: c.buildQuality!, scopeThinking: c.scopeThinking! }) : null;
                      return (
                        <div key={c.id} style={{ borderTop: "1px solid var(--sand-20)", paddingTop: ".5rem" }}>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <a
                                href={`https://trello.com/c/${c.trelloCardId}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}
                              >
                                {c.cardName}
                              </a>
                              <div className="body-small">{c.developer}</div>
                            </div>
                            {total == null ? (
                              <span className="pill pill-sm pill-default">Not scored</span>
                            ) : (
                              <span className={`pill pill-sm ${total < TALK_BELOW ? "pill-orange" : "pill-green"}`}>{total} / 9</span>
                            )}
                          </div>
                          {(scored || c.reason || c.doneWell || c.toWorkOn) && (
                            <dl className="body-small mt-1" style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: ".125rem 1rem" }}>
                              {c.reason && (
                                <>
                                  <dt>Why picked</dt>
                                  <dd>{c.reason}</dd>
                                </>
                              )}
                              {scored && (
                                <>
                                  <dt>Scores</dt>
                                  <dd>
                                    Understanding {c.understanding} · Build quality {c.buildQuality} · Scope thinking {c.scopeThinking}
                                  </dd>
                                </>
                              )}
                              {c.doneWell && (
                                <>
                                  <dt>Done well</dt>
                                  <dd>{c.doneWell}</dd>
                                </>
                              )}
                              {c.toWorkOn && (
                                <>
                                  <dt>To work on</dt>
                                  <dd>{c.toWorkOn}</dd>
                                </>
                              )}
                            </dl>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <PendingLink href={`/audits?edit=${a.id}`} className="btn btn-secondary btn-sm" prefetch={false}>
                    Edit
                  </PendingLink>
                  <ConfirmButton
                    question="Delete this audit and its scorecards?"
                    confirmLabel="Yes, delete"
                    pendingLabel="Deleting…"
                    action={deleteAudit.bind(null, a.id)}
                  >
                    Delete
                  </ConfirmButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
