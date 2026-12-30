import { memo, useState } from 'react'
import type { ComponentType } from 'react'
import { Link } from '@tanstack/react-router'
import {
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  Cog,
  LogOut,
  Menu,
  Palette,
  Smartphone,
  Sparkles,
  Timer,
  UserCircle,
} from 'lucide-react'
import { AppearanceDialog } from '#/components/settings/AppearanceDialog'
import { useSignOut } from '#/components/time-tracker/offline/useSignOut'
import { Button } from '#/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from '#/components/ui/drawer'
import { AppLogo } from '#/components/ui/AppLogo'

type NavItem = {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  exact?: boolean
}

export const MobileNav = memo(function ({
  workspaceName,
  userEmail,
  timerActive,
  analyticsGroupActive,
  analyticsOpen,
  onToggleAnalytics,
  analyticsChildren,
  calendarActive,
  settingsActive,
  settingsOpen,
  onToggleSettings,
  settingsChildren,
}: {
  workspaceName: string
  userEmail: string
  timerActive: boolean
  analyticsGroupActive: boolean
  analyticsOpen: boolean
  onToggleAnalytics: () => void
  analyticsChildren: readonly NavItem[]
  calendarActive: boolean
  settingsActive: boolean
  settingsOpen: boolean
  onToggleSettings: () => void
  settingsChildren: readonly NavItem[]
}) {
  const [open, setOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const { signOut, dialog: signOutDialog } = useSignOut()

  function close() {
    setOpen(false)
  }

  function handleSignOut() {
    close()
    void signOut()
  }

  const footerItemClass =
    'flex h-control w-full items-center gap-2 rounded-full px-3 text-sm font-semibold text-smoke no-underline transition-colors hover:bg-warm-taupe hover:text-foreground'

  const hasAnalyticsChildren = analyticsChildren.length > 0
  const hasSettingsChildren = settingsChildren.length > 0

  return (
    <Drawer direction="left" open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open navigation"
          className="lg:hidden"
        >
          <Menu className="size-5" />
        </Button>
      </DrawerTrigger>

      <DrawerContent className="flex flex-col bg-eggshell p-0">
        <DrawerTitle className="sr-only">Mobile navigation</DrawerTitle>
        <DrawerDescription className="sr-only">
          Primary workspace navigation links.
        </DrawerDescription>
        <div className="flex flex-1 flex-col overflow-y-auto px-2 py-3">
          <div className="mb-3 rounded-xl border border-stone bg-warm-taupe px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="m-0 text-xs font-semibold uppercase tracking-wide text-graphite">
                  Workspace
                </p>
                <p className="m-0 mt-0.5 truncate text-sm font-bold text-foreground">
                  {workspaceName}
                </p>
                <p className="m-0 mt-0.5 truncate text-xs text-smoke">
                  {userEmail}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <AppLogo size="sm" />
                <BriefcaseBusiness className="size-4 text-primary" />
              </div>
            </div>
          </div>

          <nav className="grid gap-1.5">
            <Link
              to="/app/time-tracker"
              onClick={close}
              className={`flex h-control w-full items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors ${
                timerActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground [&_svg]:text-primary'
                  : 'text-smoke hover:bg-warm-taupe hover:text-foreground'
              }`}
            >
              <Timer className="size-4 shrink-0" />
              <span>Timer</span>
            </Link>

            <Link
              to="/app/calendar"
              onClick={close}
              className={`flex h-control w-full items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors ${
                calendarActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground [&_svg]:text-primary'
                  : 'text-smoke hover:bg-warm-taupe hover:text-foreground'
              }`}
            >
              <CalendarDays className="size-4 shrink-0" />
              <span>Calendar</span>
            </Link>

            {hasAnalyticsChildren && (
              <>
                <button
                  type="button"
                  onClick={onToggleAnalytics}
                  className={`flex h-control w-full items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors ${
                    analyticsGroupActive && !analyticsOpen
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground [&_svg]:text-primary'
                      : analyticsGroupActive
                        ? 'bg-stone/60 text-foreground [&_svg]:text-primary'
                        : 'text-smoke hover:bg-warm-taupe hover:text-foreground'
                  }`}
                >
                  <BarChart3 className="size-4 shrink-0" />
                  <span className="flex-1 text-left">Analytics</span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 transition-transform duration-200 ${
                      analyticsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {analyticsOpen && (
                  <div className="ml-3 grid gap-1.5 border-l border-stone pl-3">
                    {analyticsChildren.map((item) => {
                      const Icon = item.icon
                      return (
                        <Link
                          key={item.to}
                          to={item.to as '/app/analytics'}
                          onClick={close}
                          className="flex h-control items-center gap-2 rounded-full px-3 text-sm font-semibold text-smoke no-underline hover:bg-warm-taupe hover:text-foreground"
                          activeProps={{
                            className:
                              'flex h-control items-center gap-2 rounded-full bg-sidebar-accent px-3 text-sm font-semibold text-foreground no-underline [&_svg]:text-primary',
                          }}
                        >
                          <Icon className="size-4" />
                          {item.label}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </>
            )}

            {hasSettingsChildren && (
              <>
                <button
                  type="button"
                  onClick={onToggleSettings}
                  className={`flex h-control w-full items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors ${
                    settingsActive && !settingsOpen
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground [&_svg]:text-primary'
                      : settingsActive
                        ? 'bg-stone/60 text-foreground [&_svg]:text-primary'
                        : 'text-smoke hover:bg-warm-taupe hover:text-foreground'
                  }`}
                >
                  <Cog className="size-4 shrink-0" />
                  <span className="flex-1 text-left">Settings</span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 transition-transform duration-200 ${
                      settingsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {settingsOpen && (
                  <div className="ml-3 grid gap-1.5 border-l border-stone pl-3">
                    {settingsChildren.map((item) => {
                      const Icon = item.icon
                      return (
                        <Link
                          key={item.to}
                          to={item.to as '/app/workspace/members'}
                          onClick={close}
                          className="flex h-control items-center gap-2 rounded-full px-3 text-sm font-semibold text-smoke no-underline hover:bg-warm-taupe hover:text-foreground"
                          activeProps={{
                            className:
                              'flex h-control items-center gap-2 rounded-full bg-sidebar-accent px-3 text-sm font-semibold text-foreground no-underline [&_svg]:text-primary',
                          }}
                        >
                          <Icon className="size-4" />
                          {item.label}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </>
            )}
            <Link
              to="/"
              hash="android-app"
              onClick={close}
              className={`${footerItemClass} touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
            >
              <Smartphone className="size-4 shrink-0" aria-hidden="true" />
              Android App
            </Link>
          </nav>
        </div>

        <div className="grid gap-1.5 border-t border-stone p-2">
          <Link to="/app/profile" onClick={close} className={footerItemClass}>
            <UserCircle className="size-4" />
            Profile
          </Link>
          <Link to="/app/changelog" onClick={close} className={footerItemClass}>
            <Sparkles className="size-4" />
            What&apos;s new
          </Link>
          <button
            type="button"
            onClick={() => {
              close()
              setAppearanceOpen(true)
            }}
            className={footerItemClass}
          >
            <Palette className="size-4" />
            Appearance
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className={`${footerItemClass} hover:bg-destructive/10 hover:text-destructive`}
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </div>

        <div className="border-t border-stone p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
          <DrawerClose asChild>
            <button
              type="button"
              className="flex h-control w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-smoke transition-colors hover:bg-warm-taupe hover:text-foreground"
            >
              Close menu
            </button>
          </DrawerClose>
        </div>
      </DrawerContent>
      <AppearanceDialog
        open={appearanceOpen}
        onOpenChange={setAppearanceOpen}
      />
      {signOutDialog}
    </Drawer>
  )
})
