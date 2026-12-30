import { db } from '#/db'
import {
  sessions,
  users,
  workspaceMembers,
  auditLogs,
  userKnownIps,
} from '#/db/schema'
import { and, eq, ne, desc, gte, sql } from 'drizzle-orm'
import { sendEmail } from '#/lib/server/mailer'
import { renderSuspiciousLoginEmail } from '#/lib/server/email-templates/suspicious-login'
import type { KnownDevice } from '#/lib/server/email-templates/suspicious-login'
import { geolocateIp } from '#/lib/server/geoip'

const ALERT_COOLDOWN_MS = 60 * 60 * 1000 // 1 hour

function getResetUrl(): string {
  if (process.env.BETTER_AUTH_URL) {
    return `${process.env.BETTER_AUTH_URL}/auth/forgot-password`
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
    const base = host.startsWith('http') ? host : `https://${host}`
    return `${base}/auth/forgot-password`
  }
  return 'http://localhost:3000/auth/forgot-password'
}

export async function checkAndSendSuspiciousLoginAlert(session: {
  id: string
  userId: string
  ipAddress?: string | null
  userAgent?: string | null
}): Promise<void> {
  // Never block the login — wrap everything in a top-level try/catch
  try {
    if (!session.ipAddress) return
    const ipAddress = session.ipAddress

    // ── 1. Addresses this user signed in from before ────────────────────────
    // `user_known_ips` survives sign-out; open sessions cover users who last
    // signed in before that table existed.
    const [rememberedIps, previousSessions] = await Promise.all([
      db
        .select({
          ipAddress: userKnownIps.ipAddress,
          lastSeenAt: userKnownIps.lastSeenAt,
        })
        .from(userKnownIps)
        .where(eq(userKnownIps.userId, session.userId))
        .orderBy(desc(userKnownIps.lastSeenAt))
        .limit(50),
      db
        .select({
          ipAddress: sessions.ipAddress,
          createdAt: sessions.createdAt,
        })
        .from(sessions)
        .where(
          and(eq(sessions.userId, session.userId), ne(sessions.id, session.id)),
        )
        .orderBy(desc(sessions.createdAt))
        .limit(20),
    ])

    // Remember this address for next time, whatever we decide below.
    await db
      .insert(userKnownIps)
      .values({ userId: session.userId, ipAddress })
      .onConflictDoUpdate({
        target: [userKnownIps.userId, userKnownIps.ipAddress],
        set: { lastSeenAt: sql`now()` },
      })

    const seen = [
      ...rememberedIps.map((r) => ({
        ipAddress: r.ipAddress,
        lastSeen: r.lastSeenAt,
      })),
      ...previousSessions.flatMap((s) =>
        s.ipAddress ? [{ ipAddress: s.ipAddress, lastSeen: s.createdAt }] : [],
      ),
    ]

    // ── 2. Nothing seen before → first-ever login, no baseline to compare ──
    const knownIps = new Set(seen.map((s) => s.ipAddress))
    if (knownIps.size === 0) return

    // ── 3. IP already known → no alert needed ───────────────────────────────
    if (knownIps.has(ipAddress)) return

    // ── 4. Rate limit: skip if an alert was already sent in the last hour ───
    const cooldownCutoff = new Date(Date.now() - ALERT_COOLDOWN_MS)
    const [recentAlert] = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, 'SUSPICIOUS_LOGIN_ALERT'),
          eq(auditLogs.targetId, session.userId),
          gte(auditLogs.createdAt, cooldownCutoff),
        ),
      )
      .limit(1)
    if (recentAlert) return

    // ── 5. Fetch user details for the email ─────────────────────────────────
    const [user] = await db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1)
    if (!user) return

    // ── 6. Get a workspace ID for the audit log ──────────────────────────────
    const [membership] = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, session.userId))
      .limit(1)

    // ── 7. Enrich IP with geolocation (optional, degrades gracefully) ────────
    const geo = await geolocateIp(ipAddress)
    const location = geo?.location ?? null

    // ── 8. Build known-devices list (most recent first, deduplicated, max 5) ─
    const knownDevices: KnownDevice[] = []
    for (const s of [...seen].sort(
      (a, b) => b.lastSeen.getTime() - a.lastSeen.getTime(),
    )) {
      if (knownDevices.some((d) => d.ipAddress === s.ipAddress)) continue
      knownDevices.push({
        ipAddress: s.ipAddress,
        location: null, // skip geo calls for known devices to keep latency low
        lastSeen: s.lastSeen.toISOString(),
      })
      if (knownDevices.length >= 5) break
    }

    // ── 9. Render and send the alert email ──────────────────────────────────
    const { subject, html, text } = renderSuspiciousLoginEmail({
      name: user.name,
      ipAddress,
      userAgent: session.userAgent ?? null,
      location,
      timestamp: new Date().toISOString(),
      knownDevices,
      resetUrl: getResetUrl(),
    })

    await sendEmail({ to: user.email, subject, html, text })

    // ── 10. Record the alert in audit_logs for rate limiting ─────────────────
    if (membership) {
      await db.insert(auditLogs).values({
        workspaceId: membership.workspaceId,
        actorId: session.userId,
        action: 'SUSPICIOUS_LOGIN_ALERT',
        targetType: 'user',
        targetId: session.userId,
      })
    }
  } catch (err) {
    // Log but never surface — security alerts must not interrupt login
    console.error('[auth-security] suspicious login check failed:', err)
  }
}
