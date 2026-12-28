"use client";

import { useState } from "react";

// Page heading that shows or hides `summary` when clicked. Deliberately gives no hint that it's
// clickable (no pointer cursor, hover, tooltip or button role): the summary is meant to stay out of sight.
export function HiddenSummary({
  title,
  summary,
  children,
}: {
  title: string;
  summary: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <h1 className="page-title-main mb-1" onClick={() => setOpen((o) => !o)}>
        {title}
      </h1>
      {children}
      {open && summary}
    </>
  );
}
