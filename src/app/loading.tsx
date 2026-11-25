export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-6 animate-pulse">
      <div className="h-8 w-72 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-zinc-200/70 dark:bg-zinc-900" />
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-zinc-200/60 dark:bg-zinc-900" />
    </div>
  );
}
