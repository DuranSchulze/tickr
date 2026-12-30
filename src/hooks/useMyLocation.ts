import { useCallback, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchMyLocation,
  getMyLocationQueryKey,
} from '#/lib/time-tracker/my-location-query'
import type { MyLocation } from '#/lib/time-tracker/my-location-query'
import { captureDeviceLocation } from '#/lib/time-tracker/device-location'

/**
 * The current user's location for the Navbar badge.
 *
 * Each refresh first tries the browser's device geolocation — but only when
 * permission was already granted, so polling never triggers the permission
 * prompt. Without a device fix the server resolves the request IP to a
 * city-level location. Best-effort and refreshed while this page is open.
 *
 * `refresh` forces a fresh device fix (prompting for permission when it has
 * not been granted yet) so the user can correct an inaccurate location.
 */
export function useMyLocation(enabled = true) {
  const queryClient = useQueryClient()
  const [isRefreshing, setIsRefreshing] = useState(false)

  const query = useQuery({
    queryKey: getMyLocationQueryKey(),
    enabled,
    queryFn: async () => {
      const deviceLocation = await captureDeviceLocation({
        onlyWhenGranted: true,
        retry: false,
        timeoutMs: 6_000,
        // Refetches run every minute — a fix up to ~70s old is still fresh
        // enough and avoids a new lookup on every poll.
        maximumAgeMs: 70_000,
      })
      return fetchMyLocation(deviceLocation)
    },
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
    // Keep checking while the location page is mounted, even when its tab is
    // temporarily in the background, so a VPN/network change is picked up.
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: 'always',
  })

  const refresh = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const deviceLocation = await captureDeviceLocation()
      const data = await fetchMyLocation(deviceLocation)
      queryClient.setQueryData<MyLocation>(getMyLocationQueryKey(), data)
    } finally {
      setIsRefreshing(false)
    }
  }, [queryClient])

  return {
    ...query,
    isFetching: query.isFetching || isRefreshing,
    refresh,
  }
}
