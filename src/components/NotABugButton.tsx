"use client";

import { markNotABug } from "@/lib/actions";
import { ConfirmButton } from "@/components/ConfirmButton";

export function NotABugButton({ taskId }: { taskId: number }) {
  return (
    <ConfirmButton
      className="btn btn-tertiary btn-sm"
      question="Remove from both bug tables?"
      confirmLabel="Yes, not a bug"
      pendingLabel="Removing…"
      action={() => markNotABug(taskId)}
    >
      <svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
        <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
      </svg>
      Mark as not a bug
    </ConfirmButton>
  );
}
