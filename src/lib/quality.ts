// Delivery Quality Score: three checks scored 1 to 3 per reviewed ticket, out of 9.
// The wording is the rubric from the Delivery Quality Score document.

export const QUALITY_CHECKS = [
  {
    key: "understanding",
    label: "Understanding of the code, including what AI built",
    levels: [
      "Cannot explain how the feature works or why AI built it that way",
      "Explains the main flow, but not failures, edge cases or the reasoning",
      "Explains the full flow, failures and the reasoning, in their own words",
    ],
  },
  {
    key: "buildQuality",
    label: "Build quality and scalability",
    levels: [
      "One or more Major bad practices, or heavy searches and workflows that will not scale",
      "No Major issues, but several Minor ones",
      "No Major issues, at most one Minor, built to handle more data",
    ],
  },
  {
    key: "scopeThinking",
    label: "Scope thinking",
    levels: [
      "Built exactly what was written and missed obvious things, such as mobile, empty states or permissions",
      "Covered some edge cases, but others found later",
      "Raised and handled edge cases before building, and suggested at least one improvement",
    ],
  },
] as const;

export const LEVEL_NAMES = ["concern", "gaps", "solid"];

export const WALKTHROUGH_QUESTIONS = [
  "Walk me through what this does from start to finish. Which workflows, data types and pages are involved?",
  "What happens when the data is empty, something fails, or the screen is small? Show me where that is handled.",
  "Why did you build it this way? What would break with ten times the data, or if someone else had to change it?",
  "For any part AI built: show me one piece you checked yourself, and explain what it does without looking at the prompt.",
];

// An average below this means a conversation about what is getting in the way, not a penalty.
export const TALK_BELOW = 6;

type Scored = { understanding: number; buildQuality: number; scopeThinking: number };

export const totalScore = (s: Scored) => s.understanding + s.buildQuality + s.scopeThinking;

export function summarizeScores(cards: Scored[]) {
  const avg = (pick: (s: Scored) => number) =>
    cards.length ? cards.reduce((sum, s) => sum + pick(s), 0) / cards.length : null;
  return {
    reviewed: cards.length,
    total: avg(totalScore),
    understanding: avg((s) => s.understanding),
    buildQuality: avg((s) => s.buildQuality),
    scopeThinking: avg((s) => s.scopeThinking),
  };
}
