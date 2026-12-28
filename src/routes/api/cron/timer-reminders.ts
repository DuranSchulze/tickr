import { isAuthorizedCronRequest } from '#/lib/server/cron-request.server'
import { createFileRoute } from '@tanstack/react-router'
import { sendTimerReminders } from '#/lib/server/tracker/timer-reminders.server'

async function handleTimerRemindersCron(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const result = await sendTimerReminders()
  console.log(
    `[cron/timer-reminders] Done. checked=${result.checked} due=${result.due} sent=${result.sent} skippedAlreadySent=${result.skippedAlreadySent} failures=${result.failureCount} duration=${result.durationMs}ms`,
  )

  return new Response(JSON.stringify(result), {
    headers: { 'Content-Type': 'application/json' },
  })
}

export const Route = createFileRoute('/api/cron/timer-reminders')({
  server: {
    handlers: {
      GET: async ({ request }) => handleTimerRemindersCron(request),
      POST: async ({ request }) => handleTimerRemindersCron(request),
    },
  },
})
