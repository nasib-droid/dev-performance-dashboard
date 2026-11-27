"use client";

import { useFormStatus } from "react-dom";
import { Spinner } from "@/components/Spinner";

// Submit button for a server-action form: disabled with a spinner while the action runs.
export function SubmitButton({ children, pendingLabel = "Saving…" }: { children: React.ReactNode; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending && <Spinner />}
      {pending ? pendingLabel : children}
    </button>
  );
}
