/**
 * Read-only 25% overtime label. Pass `count` and `total` for a task group so a
 * partly marked group doesn't read as fully marked.
 */
export function Overtime25Badge({
  count = 1,
  total = 1,
}: {
  count?: number
  total?: number
}) {
  const partial = count < total
  return (
    <span
      className="shrink-0 whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
      title={
        partial
          ? `${count} of ${total} entries marked 25% overtime`
          : '25% overtime'
      }
    >
      25%{partial && ` ${count}/${total}`}
    </span>
  )
}
