"use client";

import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { AUDIT_MAJOR_TARGET, AUDIT_MINOR_TARGET } from "@/lib/targets";

// One bar group per audit; clicking it lists the tickets reviewed in that audit.
export type AuditPoint = {
  id: number;
  date: string;
  major: number;
  minor: number;
  notes: string | null;
  tasks: { name: string; assignee: string; note: string | null }[];
};

export function AuditsChart({ data }: { data: AuditPoint[] }) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = data.find((a) => a.id === selectedId) ?? null;
  const close = () => setSelectedId(null);
  const open = (point: { payload?: { id?: number } }) => {
    if (point?.payload?.id) setSelectedId(point.payload.id);
  };

  return (
    <>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ebebea" />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#77736e" }} />
          <YAxis tick={{ fontSize: 12, fill: "#77736e" }} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              background: "#ffffff",
              border: "1px solid #ebebea",
              borderRadius: 12,
              fontSize: 13,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 13, color: "#585450" }} />
          <Bar
            dataKey="major"
            fill="#dc2626"
            name="Major"
            cursor="pointer"
            onClick={open}
          />
          <Bar
            dataKey="minor"
            fill="#f97316"
            name="Minor"
            cursor="pointer"
            onClick={open}
          />
          <ReferenceLine
            y={AUDIT_MAJOR_TARGET}
            stroke="#dc2626"
            strokeDasharray="4 4"
            label={{ value: `≤${AUDIT_MAJOR_TARGET} major`, fontSize: 11, fill: "#dc2626", position: "insideTopLeft" }}
          />
          <ReferenceLine
            y={AUDIT_MINOR_TARGET}
            stroke="#ea580c"
            strokeDasharray="4 4"
            label={{ value: `≤${AUDIT_MINOR_TARGET} minor`, fontSize: 11, fill: "#ea580c", position: "insideBottomLeft" }}
          />
        </BarChart>
      </ResponsiveContainer>

      {selected && (
        <div className="modal-backdrop" onClick={close}>
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="modal-title">Audit — {selected.date}</div>
                <div className="modal-subtitle">
                  {selected.major} major · {selected.minor} minor
                  {selected.notes ? ` · ${selected.notes}` : ""}
                </div>
              </div>
              <button className="modal-close" onClick={close}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="modal-body">
              <p className="input-label mb-2" style={{ fontSize: "var(--font-size-sm)" }}>
                Tickets reviewed
              </p>
              {selected.tasks.length === 0 ? (
                <p className="body-small">No tickets recorded for this audit.</p>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Card</th>
                        <th>Developer</th>
                        <th>Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.tasks.map((t, i) => (
                        <tr key={i}>
                          <td style={{ color: "var(--sand-80)", fontWeight: "var(--weight-medium)" }}>{t.name}</td>
                          <td>{t.assignee}</td>
                          <td>{t.note ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
