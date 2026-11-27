"use client";

import { useTransition } from "react";
import { setSeverity } from "@/lib/actions";
import { Spinner } from "@/components/Spinner";

export function SeverityDropdown({ taskId }: { taskId: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <div className="select-wrap" style={{ width: "auto" }}>
        <select
          defaultValue=""
          onChange={(e) => {
            const value = e.target.value as "High" | "Medium" | "Low";
            if (value) startTransition(() => setSeverity(taskId, value));
          }}
          className="input"
          disabled={pending}
        >
          <option value="" disabled>
            Set severity…
          </option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>
      {pending && <Spinner />}
    </div>
  );
}
