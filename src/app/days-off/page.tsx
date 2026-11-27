import { desc } from "drizzle-orm";
import { db } from "@/db";
import { daysOff } from "@/db/schema";
import { addDaysOff, deleteDaysOff } from "@/lib/actions";
import { EVERYONE, availableDays } from "@/lib/daysoff";
import { KNOWN_ASSIGNEES } from "@/lib/targets";
import { ConfirmButton } from "@/components/ConfirmButton";
import { SubmitButton } from "@/components/SubmitButton";

export const dynamic = "force-dynamic";

const weekdaysIn = (from: string, to: string) =>
  availableDays([], new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`));

export default async function DaysOffPage() {
  const entries = await db.select().from(daysOff).orderBy(desc(daysOff.startDate));

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="page-title-main mb-1">Leave and public holidays</h1>
      <p className="breadcrumb mb-6">
        Days logged here are taken out of points per working day and the pace projection. A public holiday counts for
        everyone and for the team figures; leave only changes that developer&rsquo;s own figures. Weekends are already
        left out.
      </p>

      <form action={addDaysOff} className="card mb-10">
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="input-group">
            <label className="input-label" htmlFor="assignee">
              Who
            </label>
            <div className="select-wrap">
              <select id="assignee" name="assignee" required className="input" defaultValue="">
                <option value="" disabled>
                  Pick…
                </option>
                {KNOWN_ASSIGNEES.map((n) => (
                  <option key={n} value={n}>
                    {n} (leave)
                  </option>
                ))}
                <option value={EVERYONE}>Everyone (public holiday)</option>
              </select>
            </div>
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="startDate">
              From
            </label>
            <input id="startDate" name="startDate" type="date" required className="input" />
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="endDate">
              To
            </label>
            <input id="endDate" name="endDate" type="date" className="input" />
            <span className="input-hint">Leave empty for a single day.</span>
          </div>
        </div>
        <div className="input-group mb-5">
          <label className="input-label" htmlFor="note">
            Note
          </label>
          <input id="note" name="note" maxLength={200} className="input" placeholder="e.g. Diwali, annual leave" />
        </div>
        <SubmitButton>Add days off</SubmitButton>
      </form>

      <h2 className="heading-3 mb-4">Logged days off</h2>
      {entries.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-title">Nothing logged yet</div>
          <div className="empty-desc">Leave and public holidays you add above will show up here.</div>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Who</th>
                <th>Dates</th>
                <th>Working days</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>
                    {e.assignee === EVERYONE ? "Everyone" : e.assignee}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {e.startDate}
                    {e.endDate !== e.startDate && ` to ${e.endDate}`}
                  </td>
                  <td>{weekdaysIn(e.startDate, e.endDate)}</td>
                  <td>{e.note}</td>
                  <td>
                    <ConfirmButton
                      question="Remove?"
                      confirmLabel="Yes, remove"
                      pendingLabel="Removing…"
                      action={deleteDaysOff.bind(null, e.id)}
                    >
                      Remove
                    </ConfirmButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
