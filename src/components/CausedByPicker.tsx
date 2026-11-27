"use client";

import { useState, useTransition } from "react";
import { setCausedBy } from "@/lib/actions";
import { Combobox } from "@/components/Combobox";
import { Spinner } from "@/components/Spinner";

type Option = { id: number; name: string; assignee: string; deliveredAt: string };

export function CausedByPicker({
  taskId,
  causedByTaskId,
  options,
}: {
  taskId: number;
  causedByTaskId: number | null;
  options: Option[];
}) {
  const [value, setValue] = useState(causedByTaskId ? String(causedByTaskId) : "");
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-2" style={{ width: 260 }}>
      <Combobox
        small
        minWidth={460}
        placeholder="Pick the task…"
        searchPlaceholder="Search by task name, developer or date…"
        clearLabel="No cause (clear)"
        value={value}
        options={options
          .filter((o) => o.id !== taskId)
          .toSorted((a, b) => a.assignee.localeCompare(b.assignee)) // group by developer, newest first within
          .map((o) => ({ value: String(o.id), label: o.name, group: o.assignee, hint: o.deliveredAt }))}
        onSelect={(v) => {
          setValue(v);
          startTransition(() => setCausedBy(taskId, v ? Number(v) : null));
        }}
      />
      {pending && <Spinner />}
    </div>
  );
}
