import {
  pgTable,
  pgEnum,
  varchar,
  boolean,
  timestamp,
  date,
  text,
  integer,
  bigint,
  numeric,
  index,
  uniqueIndex,
  primaryKey,
  uuid,
  check,
  jsonb,
  doublePrecision,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { createId } from '@paralleldrive/cuid2'

// ── Enums ────────────────────────────────────────────────────────────────────

export const genderEnum = pgEnum('Gender', [
  'MALE',
  'FEMALE',
  'NON_BINARY',
  'PREFER_NOT_TO_SAY',
])

export const maritalStatusEnum = pgEnum('MaritalStatus', [
  'SINGLE',
  'MARRIED',
  'SEPARATED',
  'WIDOWED',
  'DIVORCED',
])

export const rolePermissionEnum = pgEnum('RolePermission', [
  'OWNER',
  'ADMIN',
  'MANAGER',
  'EMPLOYEE',
])

export const clientStatusEnum = pgEnum('ClientStatus', [
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
])

export const memberStatusEnum = pgEnum('MemberStatus', [
  'INVITED',
  'ACTIVE',
  'DISABLED',
])

export const employmentTypeEnum = pgEnum('EmploymentType', [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACTOR',
  'INTERN',
  'PROBATIONARY',
])

export const employmentStatusEnum = pgEnum('EmploymentStatus', [
  'ACTIVE',
  'ON_LEAVE',
  'RESIGNED',
  'TERMINATED',
])

export const subscriptionPlanTierEnum = pgEnum('SubscriptionPlanTier', [
  'TEAM',
  'BUSINESS',
])

export const subscriptionStatusEnum = pgEnum('SubscriptionStatus', [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'CANCELED',
  'EXPIRED',
])

export const subscriptionPaymentStatusEnum = pgEnum(
  'SubscriptionPaymentStatus',
  ['PENDING', 'PAID', 'FAILED', 'REFUNDED'],
)

export const timeEntrySourceEnum = pgEnum('TimeEntrySource', [
  'TIMER',
  'MANUAL',
])

// ── Auth tables ───────────────────────────────────────────────────────────────

export const users = pgTable('users', {
  id: varchar('id', { length: 30 })
    .primaryKey()
    .$defaultFn(() => createId()),
  name: varchar('name', { length: 150 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export const sessions = pgTable(
  'sessions',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: varchar('token', { length: 255 }).notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: varchar('user_id', { length: 30 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  // `accounts` has the equivalent FK index but `sessions` never did. PostgreSQL
  // does not auto-index foreign keys, so "sign out everywhere", password-reset
  // session purges, and cascading user deletes sequentially scan what is
  // normally the largest table in a Better Auth deployment.
  (table) => [index('sessions_user_id_idx').on(table.userId)],
)

/**
 * Addresses each user has signed in from. Sessions are deleted on sign-out,
 * so they cannot tell a returning device from a new one; this table can.
 * Used by the new-device alert in `auth-security.server.ts`.
 */
export const userKnownIps = pgTable(
  'user_known_ips',
  {
    userId: varchar('user_id', { length: 30 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ipAddress: text('ip_address').notNull(),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.ipAddress] })],
)

export const accounts = pgTable(
  'accounts',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    accountId: varchar('account_id', { length: 255 }).notNull(),
    providerId: varchar('provider_id', { length: 255 }).notNull(),
    userId: varchar('user_id', { length: 30 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('accounts_user_id_idx').on(table.userId)],
)

export const verifications = pgTable('verifications', {
  id: varchar('id', { length: 255 }).primaryKey(),
  identifier: varchar('identifier', { length: 255 }).notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date()),
})

/**
 * better-auth rate-limit storage (model name `rateLimit`). Only used when
 * `rateLimit.storage` is set to `'database'` in `src/lib/auth.ts`; the app
 * currently uses the per-instance memory store, so this table is prepared but
 * unused. See plans/quick-fix/server-hygiene.md item 3.
 */
export const rateLimits = pgTable('rate_limit', {
  id: varchar('id', { length: 64 }).primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
})

// ── OAuth provider (read-only MCP) ───────────────────────────────────────────
// Owned by `@better-auth/oauth-provider@1.6.18`. Property names must match the
// plugin's `schema` fields exactly; `scopes` and the URI lists are native
// `text[]` because the Drizzle adapter reports `supportsArrays` for `pg`.
// Tokens are stored as `hashMcpToken` digests, never raw.
// See .harness/tickr-mcp-read-only/workflow.md step 3.

export const oauthClients = pgTable(
  'oauth_clients',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    clientId: varchar('client_id', { length: 255 }).notNull().unique(),
    clientSecret: text('client_secret'),
    disabled: boolean('disabled').default(false),
    skipConsent: boolean('skip_consent'),
    enableEndSession: boolean('enable_end_session'),
    subjectType: text('subject_type'),
    scopes: text('scopes').array(),
    userId: varchar('user_id', { length: 30 }).references(() => users.id, {
      onDelete: 'cascade',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }),
    name: text('name'),
    uri: text('uri'),
    icon: text('icon'),
    contacts: text('contacts').array(),
    tos: text('tos'),
    policy: text('policy'),
    softwareId: text('software_id'),
    softwareVersion: text('software_version'),
    softwareStatement: text('software_statement'),
    redirectUris: text('redirect_uris').array().notNull(),
    postLogoutRedirectUris: text('post_logout_redirect_uris').array(),
    tokenEndpointAuthMethod: text('token_endpoint_auth_method'),
    grantTypes: text('grant_types').array(),
    responseTypes: text('response_types').array(),
    public: boolean('public'),
    type: text('type'),
    requirePKCE: boolean('require_pkce'),
    referenceId: text('reference_id'),
    metadata: jsonb('metadata'),
  },
  (table) => [index('oauth_clients_user_id_idx').on(table.userId)],
)

export const oauthRefreshTokens = pgTable(
  'oauth_refresh_tokens',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    token: text('token').notNull().unique(),
    clientId: varchar('client_id', { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    sessionId: varchar('session_id', { length: 255 }).references(
      () => sessions.id,
      { onDelete: 'set null' },
    ),
    userId: varchar('user_id', { length: 30 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }),
    revoked: timestamp('revoked', { withTimezone: true }),
    authTime: timestamp('auth_time', { withTimezone: true }),
    scopes: text('scopes').array().notNull(),
  },
  (table) => [
    index('oauth_refresh_tokens_client_id_idx').on(table.clientId),
    index('oauth_refresh_tokens_session_id_idx').on(table.sessionId),
    index('oauth_refresh_tokens_user_client_idx').on(
      table.userId,
      table.clientId,
    ),
  ],
)

export const oauthAccessTokens = pgTable(
  'oauth_access_tokens',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    token: text('token').unique(),
    clientId: varchar('client_id', { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    sessionId: varchar('session_id', { length: 255 }).references(
      () => sessions.id,
      { onDelete: 'set null' },
    ),
    userId: varchar('user_id', { length: 30 }).references(() => users.id, {
      onDelete: 'cascade',
    }),
    referenceId: text('reference_id'),
    refreshId: varchar('refresh_id', { length: 255 }).references(
      () => oauthRefreshTokens.id,
      { onDelete: 'cascade' },
    ),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }),
    scopes: text('scopes').array().notNull(),
  },
  (table) => [
    index('oauth_access_tokens_client_id_idx').on(table.clientId),
    index('oauth_access_tokens_session_id_idx').on(table.sessionId),
    index('oauth_access_tokens_refresh_id_idx').on(table.refreshId),
    index('oauth_access_tokens_user_client_idx').on(
      table.userId,
      table.clientId,
    ),
  ],
)

export const oauthConsents = pgTable(
  'oauth_consents',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    clientId: varchar('client_id', { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 30 }).references(() => users.id, {
      onDelete: 'cascade',
    }),
    referenceId: text('reference_id'),
    scopes: text('scopes').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }),
  },
  (table) => [
    index('oauth_consents_client_id_idx').on(table.clientId),
    index('oauth_consents_user_client_idx').on(table.userId, table.clientId),
  ],
)

/**
 * Authentication abuse counters — our own throttling state for every password
 * path (browser sign-in, public-API login, developer login, registration).
 *
 * Kept separate from `rate_limit` on purpose: that table is owned by Better
 * Auth's limiter and its row semantics are not ours to repurpose. See
 * `plans/authentication-abuse-protection/PLAN.md` §7.
 *
 * `bucket` is an HMAC of `scope:operation:identifier`, so no raw email address
 * or IP is ever stored. Rows are fixed-window counters (see
 * `src/lib/server/auth-abuse.server.ts`); `strikes` and `cooldownUntil` are
 * reserved for escalating cooldowns and are not written yet.
 */
export const authAbuseCounters = pgTable(
  'auth_abuse_counters',
  {
    bucket: varchar('bucket', { length: 64 }).primaryKey(),
    scope: varchar('scope', { length: 24 }).notNull(),
    operation: varchar('operation', { length: 32 }).notNull(),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    count: integer('count').notNull().default(0),
    strikes: integer('strikes').notNull().default(0),
    cooldownUntil: timestamp('cooldown_until', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('auth_abuse_counters_updated_at_idx').on(table.updatedAt)],
)

// ── Profile tables ────────────────────────────────────────────────────────────

export const userProfiles = pgTable(
  'user_profiles',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 30 })
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    firstName: varchar('first_name', { length: 50 }).notNull(),
    middleName: varchar('middle_name', { length: 50 }),
    lastName: varchar('last_name', { length: 50 }).notNull(),
    birthDate: date('birth_date'),
    gender: genderEnum('gender'),
    maritalStatus: maritalStatusEnum('marital_status'),
    contactNumber: varchar('contact_number', { length: 50 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('user_profiles_last_first_idx').on(table.lastName, table.firstName),
  ],
)

export const userAddresses = pgTable(
  'user_addresses',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    userProfileId: varchar('user_profile_id', { length: 30 })
      .notNull()
      .unique()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    buildingNo: varchar('building_no', { length: 50 }),
    street: varchar('street', { length: 100 }),
    city: varchar('city', { length: 100 }),
    province: varchar('province', { length: 100 }),
    postalCode: varchar('postal_code', { length: 20 }),
    country: varchar('country', { length: 100 })
      .notNull()
      .default('Philippines'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('user_addresses_city_province_idx').on(table.city, table.province),
  ],
)

// ── Workspace tables ──────────────────────────────────────────────────────────

export const workspaces = pgTable('workspaces', {
  id: varchar('id', { length: 30 })
    .primaryKey()
    .$defaultFn(() => createId()),
  name: varchar('name', { length: 150 }).notNull(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  timezone: varchar('timezone', { length: 80 })
    .notNull()
    .default('Asia/Manila'),
  defaultBillableRate: numeric('default_billable_rate', {
    precision: 12,
    scale: 2,
  })
    .notNull()
    .default('0'),
  billableCurrency: varchar('billable_currency', { length: 8 })
    .notNull()
    .default('PHP'),
  billingExempt: boolean('billing_exempt').notNull().default(false),
  locationTrackingEnabled: boolean('location_tracking_enabled')
    .notNull()
    .default(true),
  expectedDailyHours: numeric('expected_daily_hours', {
    precision: 4,
    scale: 2,
  })
    .notNull()
    .default('8.00'),
  payrollCutoffDays: jsonb('payroll_cutoff_days')
    .$type<number[]>()
    .notNull()
    .default([15]),
  googleSheetUrl: varchar('google_sheet_url', { length: 500 }),
  googleSheetSyncedAt: timestamp('google_sheet_synced_at', {
    withTimezone: true,
  }),
  googleSheetSyncedBy: varchar('google_sheet_synced_by', { length: 30 }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export const workspaceRoles = pgTable(
  'workspace_roles',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    permissionLevel: rolePermissionEnum('permission_level')
      .notNull()
      .default('EMPLOYEE'),
    permissionOverrides: jsonb('permission_overrides')
      .$type<Record<string, boolean>>()
      .notNull()
      .default({}),
    color: varchar('color', { length: 20 }).notNull().default('#6366f1'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('workspace_roles_workspace_id_name_unique').on(
      table.workspaceId,
      table.name,
    ),
    index('workspace_roles_workspace_permission_idx').on(
      table.workspaceId,
      table.permissionLevel,
    ),
  ],
)

export const departments = pgTable(
  'departments',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    color: varchar('color', { length: 20 }).notNull().default('#6366f1'),
    headMemberId: varchar('head_member_id', { length: 30 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('departments_workspace_id_name_unique').on(
      table.workspaceId,
      table.name,
    ),
    index('departments_head_member_idx').on(table.headMemberId),
  ],
)

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 30 }).references(() => users.id, {
      onDelete: 'set null',
    }),
    email: varchar('email', { length: 255 }).notNull(),
    workspaceRoleId: varchar('workspace_role_id', { length: 30 }).references(
      () => workspaceRoles.id,
      { onDelete: 'set null' },
    ),
    status: memberStatusEnum('status').notNull().default('INVITED'),
    weeklyReportEmailEnabled: boolean('weekly_report_email_enabled')
      .notNull()
      .default(true),
    weeklyReportEnabledAt: timestamp('weekly_report_enabled_at', {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    billableRate: numeric('billable_rate', { precision: 12, scale: 2 }),
    departmentId: varchar('department_id', { length: 30 }).references(
      () => departments.id,
      { onDelete: 'set null' },
    ),
    departmentAssignedAt: timestamp('department_assigned_at', {
      withTimezone: true,
    }),
    invitedById: varchar('invited_by_id', { length: 30 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('workspace_members_workspace_id_email_unique').on(
      table.workspaceId,
      table.email,
    ),
    index('workspace_members_workspace_role_idx').on(
      table.workspaceId,
      table.workspaceRoleId,
    ),
    index('workspace_members_user_id_idx').on(table.userId),
    index('workspace_members_department_id_idx').on(table.departmentId),
    index('workspace_members_invited_by_idx').on(table.invitedById),
  ],
)

// ── Subscription tables ──────────────────────────────────────────────────────

export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    slug: varchar('slug', { length: 40 }).notNull().unique(),
    name: varchar('name', { length: 80 }).notNull(),
    tier: subscriptionPlanTierEnum('tier').notNull(),
    tagline: text('tagline').notNull(),
    features: jsonb('features').$type<string[]>().notNull().default([]),
    currency: varchar('currency', { length: 3 }).notNull().default('USD'),
    monthlyPriceCents: integer('monthly_price_cents').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    isPublic: boolean('is_public').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('subscription_plans_public_sort_idx').on(
      table.isPublic,
      table.sortOrder,
    ),
  ],
)

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    planId: varchar('plan_id', { length: 30 })
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' }),
    status: subscriptionStatusEnum('status').notNull().default('TRIALING'),
    trialStartedAt: timestamp('trial_started_at', { withTimezone: true }),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    currentPeriodStartedAt: timestamp('current_period_started_at', {
      withTimezone: true,
    }).notNull(),
    currentPeriodEndsAt: timestamp('current_period_ends_at', {
      withTimezone: true,
    }).notNull(),
    xenditPaymentSessionId: varchar('xendit_payment_session_id', {
      length: 120,
    }),
    xenditCustomerId: varchar('xendit_customer_id', { length: 120 }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    canceledAt: timestamp('canceled_at', { withTimezone: true }),
    dataRetentionUntil: timestamp('data_retention_until', {
      withTimezone: true,
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('subscriptions_workspace_unique').on(table.workspaceId),
    uniqueIndex('subscriptions_xendit_session_unique').on(
      table.xenditPaymentSessionId,
    ),
    index('subscriptions_status_period_idx').on(
      table.status,
      table.currentPeriodEndsAt,
    ),
  ],
)

export const subscriptionInvoices = pgTable(
  'subscription_invoices',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    subscriptionId: varchar('subscription_id', { length: 30 })
      .notNull()
      .references(() => subscriptions.id, { onDelete: 'cascade' }),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    xenditPaymentSessionId: varchar('xendit_payment_session_id', {
      length: 120,
    })
      .notNull()
      .unique(),
    xenditReferenceId: varchar('xendit_reference_id', { length: 120 })
      .notNull()
      .unique(),
    paymentLinkUrl: text('payment_link_url').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    status: subscriptionPaymentStatusEnum('status')
      .notNull()
      .default('PENDING'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('subscription_invoices_workspace_created_idx').on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
)

export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    subscriptionId: varchar('subscription_id', { length: 30 })
      .notNull()
      .references(() => subscriptions.id, { onDelete: 'cascade' }),
    invoiceId: varchar('invoice_id', { length: 30 }).references(
      () => subscriptionInvoices.id,
      { onDelete: 'set null' },
    ),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    xenditPaymentId: varchar('xendit_payment_id', { length: 120 })
      .notNull()
      .unique(),
    amountCents: integer('amount_cents').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    status: subscriptionPaymentStatusEnum('status').notNull(),
    paymentMethod: varchar('payment_method', { length: 80 }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('subscription_payments_workspace_created_idx').on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
)

export const workspaceApiKeys = pgTable(
  'workspace_api_keys',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdByUserId: varchar('created_by_user_id', { length: 30 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    createdByMemberId: varchar('created_by_member_id', {
      length: 30,
    }).references(() => workspaceMembers.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 100 }).notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    tokenPrefix: varchar('token_prefix', { length: 24 }).notNull(),
    lastFour: varchar('last_four', { length: 4 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    lastUsedIp: varchar('last_used_ip', { length: 64 }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByUserId: varchar('revoked_by_user_id', { length: 30 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('workspace_api_keys_workspace_idx').on(table.workspaceId),
    index('workspace_api_keys_workspace_revoked_idx').on(
      table.workspaceId,
      table.revokedAt,
    ),
    index('workspace_api_keys_workspace_expires_idx').on(
      table.workspaceId,
      table.expiresAt,
    ),
    index('workspace_api_keys_created_by_user_idx').on(table.createdByUserId),
  ],
)

export const developerAccounts = pgTable(
  'developer_accounts',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdByUserId: varchar('created_by_user_id', { length: 30 }).references(
      () => users.id,
      { onDelete: 'set null' },
    ),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    permissionLevel: rolePermissionEnum('permission_level')
      .notNull()
      .default('OWNER'),
    isActive: boolean('is_active').notNull().default(true),
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('developer_accounts_workspace_email_unique').on(
      table.workspaceId,
      table.email,
    ),
    index('developer_accounts_email_idx').on(table.email),
    index('developer_accounts_workspace_idx').on(table.workspaceId),
  ],
)

export const workspaceInvites = pgTable(
  'workspace_invites',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }).notNull(),
    workspaceRoleId: varchar('workspace_role_id', { length: 30 }).references(
      () => workspaceRoles.id,
      { onDelete: 'set null' },
    ),
    departmentId: varchar('department_id', { length: 30 }).references(
      () => departments.id,
      { onDelete: 'set null' },
    ),
    invitedById: varchar('invited_by_id', { length: 30 }).references(
      () => workspaceMembers.id,
      { onDelete: 'set null' },
    ),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    joinCode: varchar('join_code', { length: 10 }).unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('workspace_invites_workspace_id_email_unique').on(
      table.workspaceId,
      table.email,
    ),
    index('workspace_invites_workspace_id_idx').on(table.workspaceId),
    index('workspace_invites_invited_by_idx').on(table.invitedById),
    index('workspace_invites_department_id_idx').on(table.departmentId),
  ],
)

export const cohorts = pgTable(
  'cohorts',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    departmentId: varchar('department_id', { length: 30 }).references(
      () => departments.id,
      { onDelete: 'set null' },
    ),
    name: varchar('name', { length: 120 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('cohorts_workspace_dept_name_unique').on(
      table.workspaceId,
      table.departmentId,
      table.name,
    ),
    index('cohorts_department_id_idx').on(table.departmentId),
  ],
)

export const cohortMembers = pgTable(
  'cohort_members',
  {
    cohortId: varchar('cohort_id', { length: 30 })
      .notNull()
      .references(() => cohorts.id, { onDelete: 'cascade' }),
    memberId: varchar('member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.cohortId, table.memberId] }),
    index('cohort_members_member_id_idx').on(table.memberId),
  ],
)

// ── Catalog tables ────────────────────────────────────────────────────────────

export const clients = pgTable(
  'clients',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    clientStatus: clientStatusEnum('client_status').notNull().default('ACTIVE'),
    defaultBillableRate: numeric('default_billable_rate', {
      precision: 12,
      scale: 2,
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('clients_workspace_id_name_unique').on(
      table.workspaceId,
      table.name,
    ),
    check(
      'clients_default_billable_rate_nonnegative',
      sql`${table.defaultBillableRate} is null or ${table.defaultBillableRate} >= 0`,
    ),
  ],
)

export const memberClientBillableRates = pgTable(
  'member_client_billable_rates',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    clientId: varchar('client_id', { length: 30 })
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    billableRate: numeric('billable_rate', {
      precision: 12,
      scale: 2,
    }).notNull(),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('member_client_rates_workspace_member_client_idx').on(
      table.workspaceId,
      table.workspaceMemberId,
      table.clientId,
    ),
    index('member_client_rates_member_client_from_idx').on(
      table.workspaceMemberId,
      table.clientId,
      table.effectiveFrom,
    ),
    uniqueIndex('member_client_rates_member_client_from_unique').on(
      table.workspaceMemberId,
      table.clientId,
      table.effectiveFrom,
    ),
    check(
      'member_client_rates_billable_rate_nonnegative',
      sql`${table.billableRate} >= 0`,
    ),
    check(
      'member_client_rates_effective_dates_valid',
      sql`${table.effectiveTo} is null or ${table.effectiveTo} >= ${table.effectiveFrom}`,
    ),
  ],
)

export const projects = pgTable(
  'projects',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    clientId: varchar('client_id', { length: 30 })
      .notNull()
      .references(() => clients.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 120 }).notNull(),
    color: varchar('color', { length: 20 }).notNull().default('#2563eb'),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('projects_workspace_id_client_id_name_unique').on(
      table.workspaceId,
      table.clientId,
      table.name,
    ),
    index('projects_client_id_idx').on(table.clientId),
    // Supports the catalog page query: WHERE workspace_id = ? ORDER BY name.
    // Without this, listing projects (5k+ rows) does a full seq scan + sort on
    // every page load. With it, pagination is a bounded, pre-sorted index scan.
    // NOTE: this btree index serves ORDER BY name / pagination, but it does NOT
    // serve leading-wildcard search (`name ILIKE '%term%'`) — a btree cannot
    // satisfy an unanchored pattern. The trigram index that did (created in
    // migration 0004, dropped in 0005) has never been rebuilt; see
    // plans/database-performance for the deferred write-cost-vs-search-speed
    // decision. Do not claim this index replaces it.
    index('projects_workspace_name_idx').on(table.workspaceId, table.name),
  ],
)

export const projectTasks = pgTable(
  'project_tasks',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: varchar('project_id', { length: 30 })
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 200 }).notNull(),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('project_tasks_workspace_project_name_unique').on(
      table.workspaceId,
      table.projectId,
      table.name,
    ),
    index('project_tasks_project_id_idx').on(table.projectId),
    // Same fix `projects` received in migration 0004, for the identical
    // `WHERE workspace_id = ? AND archived = false ORDER BY name` shape: the
    // unique index above ends in `name`, so it cannot serve the sort.
    index('project_tasks_workspace_name_idx').on(table.workspaceId, table.name),
  ],
)

export const tags = pgTable(
  'tags',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    color: varchar('color', { length: 20 }).notNull().default('#14b8a6'),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('tags_workspace_id_name_unique').on(
      table.workspaceId,
      table.name,
    ),
  ],
)

export const timerPresets = pgTable(
  'timer_presets',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 50 }).notNull(),
    clientId: varchar('client_id', { length: 30 })
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    projectId: varchar('project_id', { length: 30 })
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    taskId: varchar('task_id', { length: 30 }).references(
      () => projectTasks.id,
      { onDelete: 'set null' },
    ),
    billable: boolean('billable').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('timer_presets_member_name_unique').on(
      table.workspaceMemberId,
      table.name,
    ),
    index('timer_presets_workspace_member_idx').on(
      table.workspaceId,
      table.workspaceMemberId,
    ),
  ],
)

export const timerPresetTags = pgTable(
  'timer_preset_tags',
  {
    timerPresetId: varchar('timer_preset_id', { length: 30 })
      .notNull()
      .references(() => timerPresets.id, { onDelete: 'cascade' }),
    tagId: varchar('tag_id', { length: 30 })
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.timerPresetId, table.tagId] }),
    index('timer_preset_tags_tag_id_idx').on(table.tagId),
  ],
)

// ── Time tracking ─────────────────────────────────────────────────────────────

export const timeEntries = pgTable(
  'time_entries',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    description: text('description').notNull(),
    projectId: varchar('project_id', { length: 30 }).references(
      () => projects.id,
      { onDelete: 'set null' },
    ),
    taskId: varchar('task_id', { length: 30 }).references(
      () => projectTasks.id,
      { onDelete: 'set null' },
    ),
    billable: boolean('billable').notNull().default(false),
    // Label only: marks work as 25% overtime. No pay is calculated from it.
    overtime25: boolean('overtime_25').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    entrySource: timeEntrySourceEnum('entry_source'),
    notes: text('notes'),
    ipAddress: text('ip_address'),
    location: text('location'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    // 'device' (browser geolocation) or 'network' (IP-based, city-level).
    locationSource: text('location_source', { enum: ['device', 'network'] }),
    // Radius in meters for device fixes; null for network-derived rows.
    locationAccuracyM: integer('location_accuracy_m'),
    userAgent: text('user_agent'),
    // Offline replay idempotency key: the client's queue item id. Null for
    // entries created online. See `findEntryByClientMutationId`.
    clientMutationId: varchar('client_mutation_id', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('time_entries_member_mutation_unique').on(
      table.workspaceId,
      table.workspaceMemberId,
      table.clientMutationId,
    ),
    index('time_entries_workspace_member_started_idx').on(
      table.workspaceId,
      table.workspaceMemberId,
      table.startedAt,
    ),
    index('time_entries_workspace_started_idx').on(
      table.workspaceId,
      table.startedAt,
    ),
    index('time_entries_workspace_ended_idx').on(
      table.workspaceId,
      table.endedAt,
    ),
    index('time_entries_workspace_member_ended_idx').on(
      table.workspaceId,
      table.workspaceMemberId,
      table.endedAt,
    ),
    index('time_entries_workspace_started_billable_idx')
      .on(table.workspaceId, table.startedAt)
      .where(sql`${table.billable} = true`),
    index('time_entries_project_id_idx').on(table.projectId),
    index('time_entries_task_id_idx').on(table.taskId),
    // The tracker "pulse" (polled every 30s per visible tab) runs
    // `max(updated_at)` per member. Without an index containing updated_at the
    // planner cannot satisfy max() with a backward index scan and must read
    // every entry that member has ever recorded — it degrades permanently.
    index('time_entries_ws_member_updated_idx').on(
      table.workspaceId,
      table.workspaceMemberId,
      table.updatedAt,
    ),
    // Workspace-scoped incremental sync (`updatedFilter`); the member-scoped
    // variant above does not cover a cross-member workspace query.
    index('time_entries_workspace_updated_idx').on(
      table.workspaceId,
      table.updatedAt,
    ),
    // Catalog-stats filter; the single-column project_id index only serves it
    // with a heap re-check.
    index('time_entries_workspace_project_idx').on(
      table.workspaceId,
      table.projectId,
    ),
  ],
)

export const timeEntryTags = pgTable(
  'time_entry_tags',
  {
    timeEntryId: varchar('time_entry_id', { length: 30 })
      .notNull()
      .references(() => timeEntries.id, { onDelete: 'cascade' }),
    tagId: varchar('tag_id', { length: 30 })
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.timeEntryId, table.tagId] }),
    index('time_entry_tags_tag_id_idx').on(table.tagId),
  ],
)

export const timerReminderEmails = pgTable(
  'timer_reminder_emails',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    timeEntryId: varchar('time_entry_id', { length: 30 })
      .notNull()
      .references(() => timeEntries.id, { onDelete: 'cascade' }),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    reminderDate: date('reminder_date').notNull(),
    kind: varchar('kind', { length: 10 }).notNull().default('4h'),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('timer_reminder_entry_kind_unique').on(
      table.timeEntryId,
      table.kind,
    ),
    index('timer_reminder_workspace_sent_idx').on(
      table.workspaceId,
      table.sentAt,
    ),
    index('timer_reminder_member_sent_idx').on(
      table.workspaceMemberId,
      table.sentAt,
    ),
  ],
)

export const analyticsDailyMemberMetrics = pgTable(
  'analytics_daily_member_metrics',
  {
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    departmentId: varchar('department_id', { length: 30 }).references(
      () => departments.id,
      { onDelete: 'set null' },
    ),
    entryCount: integer('entry_count').notNull().default(0),
    totalSeconds: integer('total_seconds').notNull().default(0),
    billableSeconds: integer('billable_seconds').notNull().default(0),
    nonBillableSeconds: integer('non_billable_seconds').notNull().default(0),
    billableAmount: numeric('billable_amount', {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default('0'),
    firstEntryAt: timestamp('first_entry_at', { withTimezone: true }),
    lastEntryAt: timestamp('last_entry_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.workspaceMemberId, table.date],
    }),
    index('analytics_daily_workspace_date_idx').on(
      table.workspaceId,
      table.date,
    ),
    index('analytics_daily_workspace_member_date_idx').on(
      table.workspaceId,
      table.workspaceMemberId,
      table.date,
    ),
    index('analytics_daily_workspace_department_date_idx').on(
      table.workspaceId,
      table.departmentId,
      table.date,
    ),
  ],
)

export const pendingAnalyticsRollups = pgTable(
  'pending_analytics_rollups',
  {
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.workspaceMemberId, table.date],
    }),
    index('pending_analytics_rollups_created_idx').on(table.createdAt),
  ],
)

/**
 * Logging-reward leaderboard rollup (TIM-1): one row per member per
 * workspace-local day. Unlike `analytics_daily_member_metrics` (UTC-keyed),
 * `localDate` is the entry's start date in the workspace timezone, so the
 * reward board never mis-buckets entries near local midnight.
 */
export const leaderboardMemberDaily = pgTable(
  'leaderboard_member_daily',
  {
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    localDate: date('local_date').notNull(),
    trackedSeconds: integer('tracked_seconds').notNull().default(0),
    manualSeconds: integer('manual_seconds').notNull().default(0),
    timerSeconds: integer('timer_seconds').notNull().default(0),
    entryCount: integer('entry_count').notNull().default(0),
    /** Latest greatest(created_at, ended_at) among the day's entries. */
    lastCompletedAt: timestamp('last_completed_at', { withTimezone: true }),
    /** Latest ended_at among the day's entries (overnight deadlines). */
    lastEndedAt: timestamp('last_ended_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.workspaceMemberId, table.localDate],
    }),
    index('leaderboard_member_daily_workspace_date_idx').on(
      table.workspaceId,
      table.localDate,
    ),
  ],
)

/** Local days whose leaderboard rollup still needs a (re)compute. */
export const pendingLeaderboardRollups = pgTable(
  'pending_leaderboard_rollups',
  {
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    localDate: date('local_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.workspaceMemberId, table.localDate],
    }),
    index('pending_leaderboard_rollups_created_idx').on(table.createdAt),
  ],
)

// ── Employee HR tables ────────────────────────────────────────────────────────

export const employeeProfiles = pgTable(
  'employee_profiles',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceMemberId: varchar('workspace_member_id', { length: 30 })
      .notNull()
      .unique()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    employeeNumber: varchar('employee_number', { length: 50 }),
    positionTitle: varchar('position_title', { length: 100 }),
    employmentType: employmentTypeEnum('employment_type')
      .notNull()
      .default('FULL_TIME'),
    employmentStatus: employmentStatusEnum('employment_status')
      .notNull()
      .default('ACTIVE'),
    hireDate: date('hire_date'),
    regularizationDate: date('regularization_date'),
    separationDate: date('separation_date'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('employee_profiles_employee_number_unique').on(
      table.employeeNumber,
    ),
    index('employee_profiles_employment_status_idx').on(table.employmentStatus),
  ],
)

export const employeeGovernmentIds = pgTable('employee_government_ids', {
  id: varchar('id', { length: 30 })
    .primaryKey()
    .$defaultFn(() => createId()),
  employeeProfileId: varchar('employee_profile_id', { length: 30 })
    .notNull()
    .unique()
    .references(() => employeeProfiles.id, { onDelete: 'cascade' }),
  sssNumber: varchar('sss', { length: 25 }).unique(),
  philHealthNumber: varchar('phic', { length: 25 }).unique(),
  tinNumber: varchar('tin', { length: 25 }).unique(),
  pagIbigNumber: varchar('phmd', { length: 25 }).unique(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ── Misc tables ───────────────────────────────────────────────────────────────

export const performanceShareLinks = pgTable(
  'performance_share_links',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    memberId: varchar('member_id', { length: 30 })
      .notNull()
      .unique()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    token: varchar('token', { length: 64 }).notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('performance_share_links_token_idx').on(table.token)],
)

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: varchar('id', { length: 30 })
      .primaryKey()
      .$defaultFn(() => createId()),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    actorId: varchar('actor_id', { length: 30 }),
    actorEmail: varchar('actor_email', { length: 255 }),
    action: varchar('action', { length: 50 }).notNull(),
    targetType: varchar('target_type', { length: 50 }),
    targetId: varchar('target_id', { length: 30 }),
    details: text('details'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('audit_logs_workspace_created_idx').on(
      table.workspaceId,
      table.createdAt,
    ),
    index('audit_logs_workspace_action_idx').on(
      table.workspaceId,
      table.action,
    ),
  ],
)

// ── Newsletter subscribers ──────────────────────────────────────────────────

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: varchar({ length: 16 })
    .primaryKey()
    .$defaultFn(() => createId()),
  email: varchar({ length: 255 }).notNull().unique(),
  status: varchar({ length: 20 }).notNull().default('active'),
  subscribedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

// ── Exported types ────────────────────────────────────────────────────────────

export type RolePermission = (typeof rolePermissionEnum.enumValues)[number]
export type MemberStatus = (typeof memberStatusEnum.enumValues)[number]
export type ClientStatus = (typeof clientStatusEnum.enumValues)[number]
export type EmploymentType = (typeof employmentTypeEnum.enumValues)[number]
export type EmploymentStatus = (typeof employmentStatusEnum.enumValues)[number]
export type Gender = (typeof genderEnum.enumValues)[number]
export type MaritalStatus = (typeof maritalStatusEnum.enumValues)[number]
export type SubscriptionPlanTier =
  (typeof subscriptionPlanTierEnum.enumValues)[number]
export type SubscriptionStatus =
  (typeof subscriptionStatusEnum.enumValues)[number]
export type SubscriptionPaymentStatus =
  (typeof subscriptionPaymentStatusEnum.enumValues)[number]

export const weekdayConfirmations = pgTable(
  'weekday_confirmations',
  {
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    memberId: varchar('member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    localDate: date('local_date').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.memberId, table.localDate],
    }),
    check(
      'weekday_confirmation_weekday',
      sql`extract(isodow from ${table.localDate}) between 1 and 5`,
    ),
  ],
)

export const weeklyDepartmentReports = pgTable(
  'weekly_department_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    departmentId: varchar('department_id', { length: 30 })
      .notNull()
      .references(() => departments.id, { onDelete: 'cascade' }),
    weekStart: date('week_start').notNull(),
    weekEnd: date('week_end').notNull(),
    timezone: varchar('timezone', { length: 80 }).notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('weekly_department_report_week_unique').on(
      table.workspaceId,
      table.departmentId,
      table.weekStart,
    ),
    index('weekly_department_report_expiry_idx').on(table.expiresAt),
  ],
)

// Durable weekly report scheduling and delivery. Payloads are cleared on completion.
export const weeklyReportSchedules = pgTable(
  'weekly_report_schedules',
  {
    workspaceId: varchar('workspace_id', { length: 30 })
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    timezone: varchar('timezone', { length: 80 }).notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    memberCursor: varchar('member_cursor', { length: 30 })
      .notNull()
      .default(''),
  },
  (table) => [index('weekly_schedule_due_idx').on(table.dueAt)],
)

export const weeklyReportJobs = pgTable(
  'weekly_report_jobs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    workspaceId: varchar('workspace_id', { length: 30 })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    memberId: varchar('member_id', { length: 30 })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: 'cascade' }),
    reportType: text('report_type').notNull().default('personal'),
    reportId: uuid('report_id').references(() => weeklyDepartmentReports.id, {
      onDelete: 'set null',
    }),
    attachmentRoster:
      jsonb('attachment_roster').$type<Record<string, string>>(),
    attemptStartedInLease: boolean('attempt_started_in_lease')
      .notNull()
      .default(false),
    weekStart: date('week_start').notNull(),
    weekEnd: date('week_end').notNull(),
    timezone: varchar('timezone', { length: 80 }).notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    firstAttemptAt: timestamp('first_attempt_at', { withTimezone: true }),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    leaseToken: text('lease_token'),
    payload: jsonb('payload'),
    providerId: text('provider_id'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('weekly_report_member_week_unique').on(
      table.workspaceId,
      table.memberId,
      table.weekStart,
      table.reportType,
    ),
    check(
      'weekly_report_type_check',
      sql`${table.reportType} in ('personal', 'department')`,
    ),
    index('weekly_report_pending_idx').on(table.status, table.nextAttemptAt),
    index('weekly_report_retention_idx').on(table.updatedAt),
    check(
      'weekly_report_status_check',
      sql`${table.status} in ('pending', 'processing', 'sent', 'skipped', 'retryable_failure', 'terminal_failure', 'uncertain')`,
    ),
  ],
)

export const weeklyReportThrottle = pgTable('weekly_report_throttle', {
  id: text('id').primaryKey(),
  nextAllowedAt: timestamp('next_allowed_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
