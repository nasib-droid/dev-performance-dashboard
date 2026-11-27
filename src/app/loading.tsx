// Shown while a page loads, so a click never looks like it did nothing.
export default function Loading() {
  const block = (height: number) => (
    <div className="card mb-6" style={{ height, background: "var(--sand-10)", animation: "fade-pulse 1.6s ease-in-out infinite" }} />
  );
  return (
    <main className="mx-auto max-w-5xl px-6 py-10" aria-busy="true">
      <p className="loading-state-text mb-6">Loading…</p>
      {block(72)}
      {block(88)}
      {block(360)}
      {block(240)}
    </main>
  );
}
