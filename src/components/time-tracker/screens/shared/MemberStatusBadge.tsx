export function MemberStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ACTIVE: 'bg-success/10 text-success',
    INVITED: 'bg-warning/10 text-warning',
    DISABLED: 'bg-destructive/10 text-destructive',
  }
  return (
    <span
      className={`rounded-full px-2 py-1 text-xs font-bold ${styles[status] ?? 'bg-warm-taupe text-foreground'}`}
    >
      {status}
    </span>
  )
}
