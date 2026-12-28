import { useSyncExternalStore } from 'react'

const subscribeToClientSnapshot = () => () => {}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

export function ClientOnly({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(
    subscribeToClientSnapshot,
    getClientSnapshot,
    getServerSnapshot,
  )
  if (!mounted) return <div aria-hidden="true" />
  return <>{children}</>
}

export function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-stone bg-eggshell px-4 text-center text-sm font-semibold text-smoke sm:h-[260px]">
      {label}
    </div>
  )
}
