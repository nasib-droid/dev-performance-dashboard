"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { saveAudit } from "@/lib/actions";
import { LEVEL_NAMES, QUALITY_CHECKS } from "@/lib/quality";
import { Spinner } from "@/components/Spinner";
import { Combobox } from "@/components/Combobox";

// A Trello card that can be reviewed: in QA right now (live from Trello), recently delivered, or one
// this audit already holds. `status` is shown next to it, e.g. "in QA" or "delivered 2026-11-20".
export type Ticket = { id: string; name: string; assignee: string; status: string; inQa: boolean };
type Scorecard = {
  reason: string | null;
  understanding: number | null;
  buildQuality: number | null;
  scopeThinking: number | null;
  doneWell: string | null;
  toWorkOn: string | null;
};
export type AuditDraft = {
  id: number;
  auditDate: string;
  reviewer: string | null;
  majorCount: number;
  minorCount: number;
  notes: string | null;
  tickets: (Scorecard & { trelloCardId: string })[];
};

function TicketCard({ ticket, card, onRemove }: { ticket: Ticket; card?: Scorecard; onRemove: () => void }) {
  const id = ticket.id;
  return (
    <div style={{ border: "1px solid var(--sand-20)", borderRadius: "var(--radius-md)", padding: ".75rem 1rem" }}>
      <input type="hidden" name="cardId" value={id} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <div style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>{ticket.name}</div>
          <div className="body-small">
            {ticket.assignee} · {ticket.status}
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRemove}>
          Remove
        </button>
      </div>
      <details className="mt-2" open={card?.understanding != null}>
        <summary className="body-small" style={{ cursor: "pointer", color: "var(--sand-70)" }}>
          Score this ticket (optional)
        </summary>
        <fieldset className="mt-3" style={{ display: "grid", gap: "1rem" }}>
          <div className="input-group">
            <label className="input-label" htmlFor={`reason-${id}`}>
              Why this ticket was picked
            </label>
            <input id={`reason-${id}`} name={`reason-${id}`} maxLength={2000} className="input" defaultValue={card?.reason ?? ""} />
          </div>
          {QUALITY_CHECKS.map((check) => (
            <div key={check.key}>
              <div className="input-label mb-2">{check.label}</div>
              <div style={{ display: "grid", gap: ".375rem" }}>
                {check.levels.map((text, i) => (
                  <label key={i} className="score-option">
                    <input type="radio" name={`${check.key}-${id}`} value={i + 1} defaultChecked={card?.[check.key] === i + 1} />
                    <span>
                      <strong style={{ fontWeight: "var(--weight-medium)" }}>
                        {i + 1}: {LEVEL_NAMES[i]}.
                      </strong>{" "}
                      {text}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ justifySelf: "start" }}
            onClick={(e) =>
              e.currentTarget
                .closest("fieldset")
                ?.querySelectorAll<HTMLInputElement>("input[type=radio]")
                .forEach((r) => (r.checked = false))
            }
          >
            Clear scores
          </button>
          {[
            { name: "doneWell", label: "One thing done well", value: card?.doneWell },
            { name: "toWorkOn", label: "One thing to work on", value: card?.toWorkOn },
          ].map((f) => (
            <div key={f.name} className="input-group">
              <label className="input-label" htmlFor={`${f.name}-${id}`}>
                {f.label}
              </label>
              <textarea id={`${f.name}-${id}`} name={`${f.name}-${id}`} rows={2} maxLength={2000} className="input" defaultValue={f.value ?? ""} />
            </div>
          ))}
        </fieldset>
      </details>
    </div>
  );
}

export function AuditForm({ tickets, editing, today }: { tickets: Ticket[]; editing: AuditDraft | null; today: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [picked, setPicked] = useState<string[]>(editing?.tickets.map((t) => t.trelloCardId) ?? []);
  const byId = new Map(tickets.map((t) => [t.id, t]));

  return (
    // Submitted by hand rather than with action={}, so a validation error doesn't clear what was typed.
    <form
      key={formKey}
      className="card mb-10"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await saveAudit(data);
          setError(result?.error ?? null);
          if (result && !result.error && !editing) {
            setPicked([]);
            setFormKey((k) => k + 1);
          }
        });
      }}
    >
      <h2 className="heading-3 mb-4">{editing ? "Edit audit" : "Log an audit"}</h2>
      {editing && <input type="hidden" name="id" value={editing.id} />}

      <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="input-group col-span-2 sm:col-span-1">
          <label className="input-label" htmlFor="auditDate">
            Date
          </label>
          <input id="auditDate" name="auditDate" type="date" required className="input" defaultValue={editing?.auditDate ?? today} />
        </div>
        <div className="input-group col-span-2 sm:col-span-1">
          <label className="input-label" htmlFor="reviewer">
            Reviewer
          </label>
          <input id="reviewer" name="reviewer" maxLength={60} className="input" defaultValue={editing?.reviewer ?? ""} />
        </div>
        <div className="input-group">
          <label className="input-label" htmlFor="majorCount">
            Major bad practices
          </label>
          <input id="majorCount" name="majorCount" type="number" min={0} required className="input" defaultValue={editing?.majorCount ?? 0} />
        </div>
        <div className="input-group">
          <label className="input-label" htmlFor="minorCount">
            Minor bad practices
          </label>
          <input id="minorCount" name="minorCount" type="number" min={0} required className="input" defaultValue={editing?.minorCount ?? 0} />
        </div>
      </div>
      <div className="input-group mb-6">
        <label className="input-label" htmlFor="notes">
          Notes and bad practices found
        </label>
        <textarea id="notes" name="notes" rows={3} maxLength={2000} className="input" defaultValue={editing?.notes ?? ""} />
      </div>

      <div className="input-label mb-1">Tickets reviewed</div>
      <p className="body-small mb-3">Optional. Add every ticket looked at in this audit, and score the ones you walked through.</p>
      <div className="mb-3" style={{ display: "grid", gap: ".75rem" }}>
        {picked.map((cardId) => {
          const ticket = byId.get(cardId);
          if (!ticket) return null;
          return (
            <TicketCard
              key={cardId}
              ticket={ticket}
              card={editing?.tickets.find((t) => t.trelloCardId === cardId)}
              onRemove={() => setPicked((p) => p.filter((x) => x !== cardId))}
            />
          );
        })}
      </div>
      <div className="mb-6">
        <Combobox
          placeholder="+ Add a ticket"
          searchPlaceholder="Search by ticket name, developer, date or “in QA”…"
          emptyText="No card in QA or delivered in the last 120 days matches."
          options={tickets
            .filter((t) => !picked.includes(t.id))
            .map((t) => ({ value: t.id, label: t.name, group: t.inQa ? "In QA now" : `Delivered: ${t.assignee}`, hint: t.status }))}
          onSelect={(value) => setPicked((p) => [...p, value])}
        />
      </div>

      {error && <p className="input-error-msg mb-3">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending && <Spinner />}
          {pending ? "Saving…" : editing ? "Save changes" : "Save audit"}
        </button>
        {editing && (
          <Link href="/audits" className="btn btn-ghost">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}
