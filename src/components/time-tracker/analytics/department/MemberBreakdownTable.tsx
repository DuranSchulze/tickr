import {
  SortButton,
  useMemberBreakdown,
} from '#/components/time-tracker/shared/member-breakdown'
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react'
import type { DepartmentMemberBreakdown } from '#/lib/server/tracker/department-dashboard.server'
import { formatCurrency } from '#/lib/time-tracker/billing'
import { formatDuration } from '#/lib/time-tracker/store'
import { DepartmentSectionFrame } from './DepartmentSectionFrame'

export function MemberBreakdownTable({
  members,
  currency,
  onViewMember,
}: {
  members: DepartmentMemberBreakdown[]
  currency: string
  onViewMember: (member: DepartmentMemberBreakdown) => void
}) {
  const { page, setPage, totalPages, paginated, sortProps } =
    useMemberBreakdown(members)

  if (members.length === 0) {
    return (
      <DepartmentSectionFrame title="Member Breakdown" subtitle="0 members">
        <p className="px-4 py-10 text-center text-sm text-smoke">
          No entries from department members in this period.
        </p>
      </DepartmentSectionFrame>
    )
  }

  return (
    <DepartmentSectionFrame
      title="Member Breakdown"
      subtitle={`${members.length} member${members.length !== 1 ? 's' : ''}`}
      bodyClassName="p-0"
    >
      <>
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
                      {formatDuration(member.totalSeconds)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-mono text-foreground">
                      {formatDuration(member.billableSeconds)}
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
                        onClick={() => onViewMember(member)}
                        className="inline-flex h-control items-center gap-1.5 rounded-full border border-stone bg-eggshell px-3 text-xs font-bold text-foreground transition-colors hover:bg-accent"
                      >
                        <Eye className="size-3.5" />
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
      </>
    </DepartmentSectionFrame>
  )
}
