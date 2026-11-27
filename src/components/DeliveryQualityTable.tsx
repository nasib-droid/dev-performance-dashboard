import { TALK_BELOW, summarizeScores } from "@/lib/quality";

type Card = { understanding: number; buildQuality: number; scopeThinking: number };
type Row = { name: string; cards: Card[]; lastReviewed: string | null; majorDelivered: number; majorReviewed: number };

const fmt = (n: number | null) => (n == null ? "—" : n.toFixed(1));

export function DeliveryQualityTable({ rows }: { rows: Row[] }) {
  const lines = rows.map((r) => ({ ...r, isTeam: false }));
  const reviewedDevs = rows.filter((r) => r.cards.length > 0).length;
  if (reviewedDevs > 1) {
    const dates = rows.map((r) => r.lastReviewed).filter((d): d is string => d != null);
    lines.push({
      name: "Team",
      cards: rows.flatMap((r) => r.cards),
      lastReviewed: dates.sort().at(-1) ?? null,
      majorDelivered: rows.reduce((n, r) => n + r.majorDelivered, 0),
      majorReviewed: rows.reduce((n, r) => n + r.majorReviewed, 0),
      isTeam: true,
    });
  }

  return (
    <div className="table-container">
      <table className="data-table">
        <thead>
          <tr>
            <th>Developer</th>
            <th>Average</th>
            <th>Understanding</th>
            <th>Build quality</th>
            <th>Scope thinking</th>
            <th>Scored</th>
            <th>Major tasks reviewed</th>
            <th>Last reviewed</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const s = summarizeScores(line.cards);
            return (
              <tr key={line.name} style={line.isTeam ? { background: "var(--sand-10)" } : undefined}>
                <td style={{ color: "var(--sand-80)", fontWeight: line.isTeam ? "var(--weight-bold)" : "var(--weight-medium)" }}>
                  {line.name}
                </td>
                <td>
                  {s.total == null ? (
                    <span className="body-small">Not reviewed in this period</span>
                  ) : (
                    <span className={`pill ${s.total < TALK_BELOW ? "pill-orange" : "pill-green"}`}>{fmt(s.total)} / 9</span>
                  )}
                </td>
                <td>{fmt(s.understanding)}</td>
                <td>{fmt(s.buildQuality)}</td>
                <td>{fmt(s.scopeThinking)}</td>
                <td>
                  {s.reviewed} {s.reviewed === 1 ? "ticket" : "tickets"}
                </td>
                <td>
                  {line.majorDelivered === 0 ? (
                    <span className="body-small">No Major tasks</span>
                  ) : (
                    <span className={`pill pill-sm ${line.majorReviewed === 0 ? "pill-orange" : "pill-default"}`}>
                      {line.majorReviewed} of {line.majorDelivered}
                    </span>
                  )}
                </td>
                <td style={{ whiteSpace: "nowrap" }}>{line.lastReviewed ?? "Never"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
