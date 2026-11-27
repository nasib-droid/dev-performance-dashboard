"use client";

import { useState, useTransition } from "react";
import { Spinner } from "@/components/Spinner";

// Two-step confirm on the page itself (browser confirm() pop-ups can be blocked silently),
// with a spinner while the server action runs.
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  pendingLabel,
  action,
  className = "btn btn-ghost btn-sm",
}: {
  children: React.ReactNode;
  question: string;
  confirmLabel: string;
  pendingLabel: string;
  action: () => Promise<unknown>;
  className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button type="button" className={className} onClick={() => setConfirming(true)}>
        {children}
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="body-small">{question}</span>
      <button
        type="button"
        className="btn btn-destructive btn-sm"
        disabled={pending}
        onClick={() => startTransition(async () => void (await action()))}
      >
        {pending && <Spinner />}
        {pending ? pendingLabel : confirmLabel}
      </button>
      {!pending && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
          Cancel
        </button>
      )}
    </span>
  );
}
