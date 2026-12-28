import { MapPin, RefreshCw } from 'lucide-react'
import { useMyLocation } from '#/hooks/useMyLocation'
import { formatCoordinates } from '#/lib/time-tracker/my-location-query'
import { cn } from '#/lib/utils'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'

/**
 * Badge showing the current user's location. A granted-permission device fix
 * is preferred (reverse-geocoded to a place name); otherwise the request IP
 * resolves to an approximate city-level location — the same network source
 * recorded on time-entry origins when no device fix is available.
 */
export function LocationBadge({ enabled = true }: { enabled?: boolean } = {}) {
  const { data, isLoading, isFetching, dataUpdatedAt, refresh } =
    useMyLocation(enabled)

  if (!enabled) return null

  const isDevice = data?.source === 'device'
  const label = isLoading ? 'Locating…' : (data?.location ?? 'Unavailable')

  const hasCoords = data
    ? data.latitude != null && data.longitude != null
    : false

  const checkedAt = dataUpdatedAt
    ? new Date(dataUpdatedAt).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })
    : null

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-full bg-muted/60 px-3 py-1.5 text-xs font-medium text-smoke transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`View location details: ${label}`}
        >
          <MapPin className="size-3.5 shrink-0" />
          <span className="max-w-32 truncate">{label}</span>
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              isDevice && data.location ? 'bg-success' : 'bg-warning',
              isFetching && 'animate-pulse',
            )}
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" sideOffset={8} className="w-72 gap-0 p-3">
        <p className="m-0 text-xs font-bold uppercase tracking-wide text-smoke">
          Your location
        </p>
        <p className="m-0 mt-1 text-sm font-medium">
          {isLoading
            ? 'Resolving your location…'
            : (data?.location ?? 'Unknown')}
        </p>
        {isDevice ? (
          <p className="m-0 mt-0.5 text-xs text-smoke">
            Device estimate
            {data.accuracyMeters != null
              ? ` · accurate to about ${data.accuracyMeters.toLocaleString('en-US')} m`
              : ''}
          </p>
        ) : (
          <p className="m-0 mt-0.5 text-xs text-smoke">
            Network estimate · resolved from your network
          </p>
        )}
        {hasCoords && (
          <p className="m-0 mt-0.5 text-xs text-smoke">
            {formatCoordinates(data!.latitude!, data!.longitude!)}
          </p>
        )}
        {data?.ipAddress && (
          <p className="m-0 mt-1 font-mono text-[11px] text-smoke">
            Network IP: {data.ipAddress}
          </p>
        )}
        <p className="m-0 mt-2 text-[11px] leading-snug text-smoke">
          This is checked automatically every minute. New time entries reuse
          this location. Use Refresh to request a precise device fix when the
          location looks wrong.
        </p>

        <div className="mt-2 flex items-center justify-between gap-2 border-t border-stone pt-2">
          <span className="text-[11px] text-smoke">
            {isFetching
              ? 'Updating…'
              : checkedAt
                ? `Checked at ${checkedAt}`
                : 'Not resolved yet'}
          </span>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={isFetching}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-smoke transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={cn('size-3', isFetching && 'animate-spin')} />
            Refresh
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
