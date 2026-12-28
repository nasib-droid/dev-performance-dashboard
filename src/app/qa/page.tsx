import { fetchQaCards, parseAssignee, parsePoints, qaArrivals } from "@/lib/trello";
import { median, workingDaysSince } from "@/lib/cycle";
import { signFeedbackLink } from "@/lib/session";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { HiddenSummary } from "@/components/HiddenSummary";

export const dynamic = "force-dynamic";

const LONG_WAIT = 5; // working days in QA before a card is highlighted

export default async function QaPage() {
  let error: string | null = null;
  let cards: Awaited<ReturnType<typeof fetchQaCards>> = [];
  try {
    cards = await fetchQaCards();
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't load cards from Trello.";
  }
  const arrivals = await qaArrivals(cards.map((c) => c.id)).catch(() => new Map<string, Date | null>());
  // Longest wait first; cards whose arrival can't be told go last.
  const rows = cards
    .map((c) => {
      const since = arrivals.get(c.id);
      return { ...c, waiting: since ? workingDaysSince(since) : null };
    })
    .sort((a, b) => (b.waiting ?? -1) - (a.waiting ?? -1));
  const links = await Promise.all(rows.map(async (c) => `/feedback/${c.id}/${await signFeedbackLink(c.id)}`));
  const typical = median(rows.flatMap((r) => (r.waiting == null ? [] : [r.waiting])));

  // Most cards first; cards without a known developer name in the title count as Unassigned.
  const totals = new Map<string, { tasks: number; points: number }>();
  for (const c of cards) {
    const developer = parseAssignee(c.name);
    const t = totals.get(developer) ?? { tasks: 0, points: 0 };
    totals.set(developer, { tasks: t.tasks + 1, points: t.points + (parsePoints(c.name) ?? 0) });
  }
  const developerTotals = [...totals].sort((a, b) => b[1].tasks - a[1].tasks || a[0].localeCompare(b[0]));
  const totalPoints = developerTotals.reduce((sum, [, t]) => sum + t.points, 0);
  const summary = [["Total in QA", { tasks: cards.length, points: totalPoints }] as const, ...developerTotals];

  const summaryLine = cards.length > 0 && (
    <p className="body-small mb-2 flex flex-wrap gap-x-5 gap-y-1">
      {summary.map(([label, t]) => (
        <span key={label}>
          {label}:{" "}
          <span style={{ color: "var(--sand-70)", fontWeight: "var(--weight-medium)" }}>
            {t.tasks} {t.tasks === 1 ? "task" : "tasks"}, {t.points} {t.points === 1 ? "pt" : "pts"}
          </span>
        </span>
      ))}
    </p>
  );

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <HiddenSummary title="QA feedback" summary={summaryLine}>
        <p className="breadcrumb mb-6">
          Cards in the In QA list, loaded live from Trello. Copy a task&rsquo;s message and paste it into the team chat, or send it to whoever should review
          it. Each submission is added to the card as a comment with the person&rsquo;s name. Links keep working after
          the card leaves QA, until it&rsquo;s archived.
        </p>
      </HiddenSummary>
      {typical != null && (
        <p className="body-small mb-4">
          Waiting is working days (weekends excluded) since the card last moved into QA, longest first. Typical wait right
          now: <strong style={{ fontWeight: "var(--weight-medium)", color: "var(--sand-70)" }}>{typical.toFixed(1)} working days</strong>.
          Orange is {LONG_WAIT}+ days.
        </p>
      )}

      {error ? (
        <div className="card empty-state">
          <div className="empty-title">Couldn&rsquo;t load the QA list</div>
          <div className="empty-desc">{error}</div>
        </div>
      ) : cards.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-title">Nothing in QA</div>
          <div className="empty-desc">Cards moved to In QA on Trello will show up here.</div>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Card</th>
                <th>Waiting</th>
                <th>Comments</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={c.id}>
                  <td style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>{c.name}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {c.waiting == null ? (
                      <span className="body-small">Unknown</span>
                    ) : (
                      <span className={`pill pill-sm ${c.waiting >= LONG_WAIT ? "pill-orange" : "pill-default"}`}>
                        {c.waiting.toFixed(1)} d
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`pill pill-sm ${c.badges.comments > 0 ? "pill-blue" : "pill-default"}`}>
                      {c.badges.comments}
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-2">
                      <a href={c.shortUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                        Open in Trello
                      </a>
                      <CopyLinkButton path={links[i]} cardName={c.name} />
                    </div>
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
