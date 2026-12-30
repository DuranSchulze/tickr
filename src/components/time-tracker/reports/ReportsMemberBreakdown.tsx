import {
  SortButton,
  useMemberBreakdown,
} from '#/components/time-tracker/shared/member-breakdown'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReportsMemberBreakdown } from '#/lib/server/tracker/reports.server'
import { formatCurrency } from '#/lib/time-tracker/billing'

function formatHours(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h === 0 && m === 0) return '—'
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

export function ReportsMemberBreakdownTable({
  members,
  currency,
  onViewMember,
}: {
  members: ReportsMemberBreakdown[]
  currency: string
  onViewMember: (memberId: string) => void
}) {
  const { page, setPage, totalPages, paginated, sortProps } =
    useMemberBreakdown(members)

  if (members.length === 0) {
    return null
  }

  return (
    <section className="min-w-0 rounded-xl border border-stone bg-eggshell shadow-[var(--shadow-whisper)]">
      <div className="border-b border-stone px-4 py-3">
        <h2 className="m-0 text-base font-black text-foreground">
          Member Breakdown
        </h2>
        <p className="m-0 mt-0.5 text-sm text-smoke">
          {members.length} member{members.length !== 1 ? 's' : ''}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-stone bg-warm-taupe">
              <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-smoke">
                Member
              </th>
              <th className="px-4 py-2.5 text-right">
                <SortButton
                  label="Tracked Hrs"
                  sortKey="totalSeconds"
                  {...sortProps}
                />
              </th>
              <th className="px-4 py-2.5 text-right">
                <SortButton
                  label="Billable Hrs"
                  sortKey="billableSeconds"
                  {...sortProps}
                />
              </th>
              <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-smoke">
                Rate/hr
              </th>
              <th className="px-4 py-2.5 text-right">
                <SortButton
                  label="Amount"
                  sortKey="billableAmount"
                  {...sortProps}
                />
              </th>
              <th className="px-4 py-2.5 text-right">
                <SortButton
                  label="Entries"
                  sortKey="entryCount"
                  {...sortProps}
                />
              </th>
              <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-smoke">
                Utilization
              </th>
              <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-smoke">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {paginated.map((member) => {
              const utilization =
                member.totalSeconds === 0
                  ? 0
                  : Math.round(
                      (member.billableSeconds / member.totalSeconds) * 100,
                    )
              return (
                <tr
                  key={member.memberId}
                  className="transition-colors hover:bg-warm-taupe/20"
                >
                  <td className="px-4 py-3">
                    <p className="m-0 text-sm font-semibold text-foreground">
                      {member.name}
                    </p>
                    <p className="m-0 text-xs text-smoke">{member.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-mono font-semibold text-foreground">
                    {formatHours(member.totalSeconds)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-mono text-foreground">
                    {formatHours(member.billableSeconds)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-mono text-smoke">
                    {member.effectiveRate > 0
                      ? formatCurrency(member.effectiveRate, currency)
                      : '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-mono font-semibold text-foreground">
                    {member.billableAmount > 0
                      ? formatCurrency(member.billableAmount, currency)
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-smoke">
                    {member.entryCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                        utilization >= 80
                          ? 'bg-success/10 text-success'
                          : utilization >= 50
                            ? 'bg-warning/10 text-warning'
                            : 'bg-warm-taupe text-smoke'
                      }`}
                    >
                      {utilization}%
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onViewMember(member.memberId)}
                      className="inline-flex h-control items-center gap-1.5 rounded-full border border-stone bg-eggshell px-3 text-xs font-bold text-foreground transition-colors hover:bg-accent"
                    >
                      View
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-stone px-4 py-3">
          <span className="text-xs text-smoke">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex size-control items-center justify-center rounded-full border border-stone text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex size-control items-center justify-center rounded-full border border-stone text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
