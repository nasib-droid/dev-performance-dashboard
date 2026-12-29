// Most bugs allowed per severity in a quarter ("2026-Q4"). Tightened from Q4 2026, matching the
// Tech goals in the Hotsourced hub; earlier quarters keep the limits they were measured against.
export function bugCaps(quarter: string) {
  return quarter < "2026-Q4" ? { High: 4, Medium: 6, Low: 10 } : { High: 2, Medium: 3, Low: 5 };
}
export const AUDIT_MAJOR_TARGET = 1;
export const AUDIT_MINOR_TARGET = 3;

// The developers whose names prefix Trello card titles ("Name - Task(points)").
export const KNOWN_ASSIGNEES = ["Nasib", "Andrew", "Himal"];

export const TASK_SIZES = [
  { label: "Minor", range: "1–3 pts", max: 3 },
  { label: "Medium", range: "4–7 pts", max: 7 },
  { label: "Major", range: "8–13 pts", max: Infinity },
] as const;

export function taskSize(points: number | null) {
  if (!points) return "Unpointed";
  return TASK_SIZES.find((s) => points <= s.max)!.label;
}
