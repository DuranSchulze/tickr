import '@tanstack/react-start/server-only'

type ApiTag =
  | 'Workspace'
  | 'Members'
  | 'Catalogs'
  | 'Time Tracking'
  | 'Integration'
  | 'Authentication'

type ApiParameter = {
  name: string
  in: 'query'
  description?: string
  required?: boolean
  schema: Record<string, unknown>
}

const paginationParameters: ApiParameter[] = [
  {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
    description: 'Number of records to return per page.',
  },
  {
    name: 'page',
    in: 'query',
    schema: { type: 'integer', minimum: 1, default: 1 },
    description: 'One-based page number.',
  },
  {
    name: 'updatedSince',
    in: 'query',
    schema: { type: 'string', format: 'date-time' },
    description: 'Only return records updated at or after this ISO datetime.',
  },
]

const searchParameter: ApiParameter = {
  name: 'search',
  in: 'query',
  schema: { type: 'string', maxLength: 255 },
  description:
    'Free-text search across the record name (and email for members).',
}

function sortParameters(sortBy: string[]): ApiParameter[] {
  return [
    {
      name: 'sortBy',
      in: 'query',
      schema: { type: 'string', enum: sortBy },
      description: 'Column to sort by.',
    },
    {
      name: 'sortDir',
      in: 'query',
      schema: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
      description: 'Sort direction.',
    },
  ]
}

function booleanFilter(name: string, description: string): ApiParameter {
  return {
    name,
    in: 'query',
    schema: { type: 'string', enum: ['true', 'false'] },
    description,
  }
}

type ListOptions = {
  summary: string
  description: string
  tag: ApiTag
  sortBy: string[]
  extraParameters?: ApiParameter[]
  responseSchema?: Record<string, unknown>
  forbidden?: boolean
}

function listPath({
  summary,
  description,
  tag,
  sortBy,
  extraParameters = [],
  responseSchema = { $ref: '#/components/schemas/ListResponse' },
  forbidden = false,
}: ListOptions) {
  return {
    get: {
      tags: [tag],
      summary,
      description,
      security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
      parameters: [
        ...paginationParameters,
        searchParameter,
        ...extraParameters,
        ...sortParameters(sortBy),
      ],
      responses: {
        '200': {
          description: 'A paginated list response.',
          content: {
            'application/json': {
              schema: responseSchema,
            },
          },
        },
        '400': { $ref: '#/components/responses/BadRequest' },
        '401': { $ref: '#/components/responses/Unauthorized' },
        ...(forbidden
          ? { '403': { $ref: '#/components/responses/Forbidden' } }
          : {}),
      },
    },
  }
}

const idFilter = (name: string, description: string): ApiParameter => ({
  name,
  in: 'query',
  schema: { type: 'string', maxLength: 30 },
  description,
})

export function getOpenApiDocument(origin?: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Tickr Workspace API',
      version: '1.2.0',
      description:
        'Read-only workspace integration API secured by workspace API keys. Create a key from Workspace settings as an Owner or Admin, then authorize requests with Authorization: Bearer <api_key> or the X-API-Key header. Keys are workspace-scoped, shown only once at creation, and can be revoked from Workspace settings. For long-lived integrations, exchange a key for a short-lived JWT via POST /api/v1/auth/sign-in and send it as Authorization: Bearer <jwt>. List endpoints support pagination (limit, page, updatedSince), free-text search, sorting (sortBy, sortDir), and resource-specific filters.',
    },
    tags: [
      {
        name: 'Authentication',
        description: 'Token issuance for API consumers.',
      },
      { name: 'Workspace', description: 'Workspace metadata endpoints.' },
      {
        name: 'Members',
        description: 'Workspace member and user activity endpoints.',
      },
      {
        name: 'Catalogs',
        description: 'Clients, projects, tasks, tags, and departments.',
      },
      {
        name: 'Time Tracking',
        description: 'Workspace time-entry endpoints.',
      },
      {
        name: 'Integration',
        description:
          'Daily time record (DTR) endpoints for payroll and HR integrations.',
      },
    ],
    servers: [{ url: origin ?? '' }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description:
            'A workspace API key or a JWT issued by /api/v1/auth/sign-in, /api/v1/auth/developer-sign-in, or /api/v1/auth/login. User JWTs return personal records on /api/v1/time-entries.',
        },
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Alternative header for the workspace API key.',
        },
      },
      responses: {
        Forbidden: {
          description:
            'The requested user, workspace, or member is not accessible, or the token’s originating membership is inactive.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
        BadRequest: {
          description: 'Invalid query parameters.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
        Unauthorized: {
          description: 'Missing, invalid, revoked, or expired API key.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
              },
              required: ['code', 'message'],
            },
          },
          required: ['error'],
        },
        PersonalWorkspace: {
          type: 'object',
          required: ['id', 'name', 'slug', 'timezone'],
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            slug: { type: 'string' },
            timezone: { type: 'string', examples: ['Asia/Manila'] },
          },
        },
        PersonalDaySummary: {
          type: 'object',
          required: [
            'workspace',
            'date',
            'timeIn',
            'timeOut',
            'durationSeconds',
            'entryCount',
            'running',
          ],
          properties: {
            workspace: { $ref: '#/components/schemas/PersonalWorkspace' },
            date: {
              type: 'string',
              format: 'date',
              description: 'Workspace-local calendar day.',
            },
            timeIn: {
              type: ['string', 'null'],
              format: 'date-time',
              description:
                'Earliest matched start clipped to the day and requested interval; null for no activity.',
            },
            timeOut: {
              type: ['string', 'null'],
              format: 'date-time',
              description:
                'Latest clipped completed end; null for no activity or an overlapping running timer.',
            },
            durationSeconds: {
              type: 'integer',
              minimum: 0,
              description:
                'Sum of clipped entry intervals, including running elapsed time as of generatedAt.',
            },
            entryCount: { type: 'integer', minimum: 0 },
            running: { type: 'boolean' },
          },
        },
        PersonalTimeEntry: {
          type: 'object',
          required: [
            'id',
            'workspaceMemberId',
            'memberName',
            'memberEmail',
            'description',
            'projectId',
            'projectName',
            'clientName',
            'taskId',
            'taskName',
            'tagIds',
            'billable',
            'startedAt',
            'endedAt',
            'durationSeconds',
            'notes',
            'createdAt',
            'updatedAt',
            'workspace',
          ],
          properties: {
            id: { type: 'string' },
            workspaceMemberId: { type: 'string' },
            memberName: { type: 'string' },
            memberEmail: { type: 'string' },
            description: { type: 'string' },
            projectId: { type: ['string', 'null'] },
            projectName: { type: ['string', 'null'] },
            clientName: { type: ['string', 'null'] },
            taskId: { type: ['string', 'null'] },
            taskName: { type: ['string', 'null'] },
            tagIds: { type: 'array', items: { type: 'string' } },
            billable: { type: 'boolean' },
            startedAt: { type: 'string', format: 'date-time' },
            endedAt: { type: ['string', 'null'], format: 'date-time' },
            durationSeconds: {
              type: 'integer',
              description:
                'Stored entry duration; daily summaries calculate clipped elapsed intervals separately.',
            },
            notes: { type: ['string', 'null'] },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
            workspace: { $ref: '#/components/schemas/PersonalWorkspace' },
          },
        },
        PersonalTimeEntriesResponse: {
          allOf: [
            { $ref: '#/components/schemas/ListResponse' },
            {
              type: 'object',
              required: ['summaries', 'generatedAt'],
              properties: {
                data: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/PersonalTimeEntry' },
                },
                summaries: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/PersonalDaySummary' },
                },
                generatedAt: { type: 'string', format: 'date-time' },
              },
            },
          ],
        },
        TimeEntriesListResponse: {
          type: 'object',
          properties: {
            data: { type: 'array', items: { type: 'object' } },
            pagination: {
              type: 'object',
              properties: {
                page: {
                  type: ['integer', 'null'],
                  description: 'Null when the request used cursor.',
                },
                limit: { type: 'integer' },
                total: { type: 'integer' },
                totalPages: { type: 'integer' },
                hasMore: { type: 'boolean' },
                nextCursor: {
                  type: ['string', 'null'],
                  description:
                    'Send as cursor to get the next page. Null on the last page.',
                },
              },
              required: [
                'page',
                'limit',
                'total',
                'totalPages',
                'hasMore',
                'nextCursor',
              ],
            },
          },
          required: ['data', 'pagination'],
        },
        ListResponse: {
          type: 'object',
          properties: {
            data: { type: 'array', items: { type: 'object' } },
            pagination: {
              type: 'object',
              properties: {
                page: { type: 'integer' },
                limit: { type: 'integer' },
                total: { type: 'integer' },
                totalPages: { type: 'integer' },
                hasMore: { type: 'boolean' },
              },
              required: ['page', 'limit', 'total', 'totalPages', 'hasMore'],
            },
          },
          required: ['data', 'pagination'],
        },
      },
    },
    paths: {
      '/api/v1/auth/sign-in': {
        post: {
          tags: ['Authentication'],
          summary: 'Sign in and receive a JWT',
          description:
            'Exchanges a workspace API key for a short-lived bearer JWT. Send the JWT as Authorization: Bearer <jwt> on subsequent requests. The raw API key also continues to work directly. Tokens expire after the configured TTL (default 1 hour); revoked or expired keys are rejected immediately.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    apiKey: {
                      type: 'string',
                      description: 'A workspace API key (tickr_...).',
                    },
                  },
                  required: ['apiKey'],
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'A bearer JWT for the API key workspace.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          token: { type: 'string' },
                          tokenType: { type: 'string', enum: ['Bearer'] },
                          expiresInSeconds: { type: 'integer' },
                          expiresAt: { type: 'string', format: 'date-time' },
                          workspace: {
                            type: 'object',
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                              slug: { type: 'string' },
                            },
                            required: ['id', 'name', 'slug'],
                          },
                        },
                        required: [
                          'token',
                          'tokenType',
                          'expiresInSeconds',
                          'expiresAt',
                          'workspace',
                        ],
                      },
                    },
                    required: ['data'],
                  },
                },
              },
            },
            '400': { $ref: '#/components/responses/BadRequest' },
            '401': { $ref: '#/components/responses/Unauthorized' },
          },
        },
      },
      '/api/v1/auth/developer-sign-in': {
        post: {
          tags: ['Authentication'],
          summary: 'Developer sign in and receive a JWT',
          description:
            'Signs in a developer access account (email and password) and returns a short-lived bearer JWT with high-level access to the account workspace. Developer accounts are created by a workspace Owner or Admin. Send the JWT as Authorization: Bearer <jwt> on subsequent requests. Disabled accounts are rejected immediately even with an unexpired token.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string', format: 'password' },
                  },
                  required: ['email', 'password'],
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'A bearer JWT for the developer account workspace.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          token: { type: 'string' },
                          tokenType: { type: 'string', enum: ['Bearer'] },
                          expiresInSeconds: { type: 'integer' },
                          expiresAt: { type: 'string', format: 'date-time' },
                          permissionLevel: {
                            type: 'string',
                            enum: ['OWNER', 'ADMIN'],
                          },
                          workspace: {
                            type: 'object',
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                              slug: { type: 'string' },
                            },
                            required: ['id', 'name', 'slug'],
                          },
                        },
                        required: [
                          'token',
                          'tokenType',
                          'expiresInSeconds',
                          'expiresAt',
                          'permissionLevel',
                          'workspace',
                        ],
                      },
                    },
                    required: ['data'],
                  },
                },
              },
            },
            '400': { $ref: '#/components/responses/BadRequest' },
            '401': { $ref: '#/components/responses/Unauthorized' },
          },
        },
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['Authentication'],
          summary: 'Sign in with Trackly credentials and receive a JWT',
          description:
            'Authenticates a Trackly account with its email and password (the same credentials used to sign in to the web app) and returns a short-lived bearer JWT scoped to the account workspace. Send the JWT as Authorization: Bearer <jwt> on subsequent requests.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string', format: 'password' },
                  },
                  required: ['email', 'password'],
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'A bearer JWT scoped to the account workspace.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          token: { type: 'string' },
                          tokenType: { type: 'string', enum: ['Bearer'] },
                          expiresInSeconds: { type: 'integer' },
                          expiresAt: { type: 'string', format: 'date-time' },
                          user: {
                            type: 'object',
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                              email: { type: 'string', format: 'email' },
                            },
                            required: ['id', 'name', 'email'],
                          },
                          workspace: {
                            type: 'object',
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                              slug: { type: 'string' },
                            },
                            required: ['id', 'name', 'slug'],
                          },
                        },
                        required: [
                          'token',
                          'tokenType',
                          'expiresInSeconds',
                          'expiresAt',
                          'user',
                          'workspace',
                        ],
                      },
                    },
                    required: ['data'],
                  },
                },
              },
            },
            '400': { $ref: '#/components/responses/BadRequest' },
            '401': { $ref: '#/components/responses/Unauthorized' },
            '403': {
              description: 'The account has no workspace access.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/auth/register': {
        post: {
          tags: ['Authentication'],
          summary: 'Create a Trackly account',
          description:
            'Creates a Trackly account with the same credentials the web sign-up form accepts. When the new account already belongs to a workspace (for example it was invited by email), a bearer JWT is returned and the response is identical to /api/v1/auth/login. Otherwise the account is created and returned with token: null so the caller can complete onboarding first.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string', format: 'password' },
                  },
                  required: ['name', 'email', 'password'],
                },
              },
            },
          },
          responses: {
            '201': {
              description:
                'The created account, with a bearer JWT when it has workspace access.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      data: {
                        type: 'object',
                        properties: {
                          user: {
                            type: 'object',
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                              email: { type: 'string', format: 'email' },
                            },
                            required: ['id', 'name', 'email'],
                          },
                          token: { type: 'string', nullable: true },
                          tokenType: { type: 'string', enum: ['Bearer'] },
                          expiresInSeconds: { type: 'integer' },
                          expiresAt: { type: 'string', format: 'date-time' },
                          workspace: {
                            type: 'object',
                            nullable: true,
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                              slug: { type: 'string' },
                            },
                          },
                        },
                        required: ['user'],
                      },
                    },
                    required: ['data'],
                  },
                },
              },
            },
            '400': { $ref: '#/components/responses/BadRequest' },
            '409': {
              description: 'An account with this email already exists.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/workspace': {
        get: {
          tags: ['Workspace'],
          summary: 'Get workspace',
          description: 'Returns metadata for the API key workspace.',
          security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
          responses: {
            '200': {
              description: 'Workspace metadata.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { type: 'object' } },
                    required: ['data'],
                  },
                },
              },
            },
            '401': { $ref: '#/components/responses/Unauthorized' },
          },
        },
      },
      '/api/v1/members': listPath({
        summary: 'List members',
        description:
          'Lists members in the API key workspace. Filter by status, role, or department, and search across name and email.',
        tag: 'Members',
        sortBy: ['name', 'email', 'status', 'createdAt', 'updatedAt'],
        extraParameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['ACTIVE', 'INVITED', 'DISABLED'] },
            description: 'Filter by member status.',
          },
          idFilter('roleId', 'Filter by workspace role id.'),
          idFilter('departmentId', 'Filter by department id.'),
        ],
      }),
      '/api/v1/dtr-integration': {
        get: {
          tags: ['Integration'],
          summary: 'Get daily time record (DTR)',
          description:
            'Returns the date label, day of week, time-in, time-out, and total logged hours for a workspace member on a workspace-local date. Use the user query parameter with an email address or display name. If date is omitted, the workspace-local current date is used.',
          security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
          parameters: [
            {
              name: 'user',
              in: 'query',
              required: true,
              schema: { type: 'string' },
              description: 'Member email address or display name search.',
            },
            {
              name: 'date',
              in: 'query',
              schema: { type: 'string', format: 'date' },
              description:
                'Workspace-local date in YYYY-MM-DD format. Defaults to today.',
            },
          ],
          responses: {
            '200': {
              description:
                'Daily time record with time-in, time-out, and total hours.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { type: 'object' } },
                    required: ['data'],
                  },
                },
              },
            },
            '400': { $ref: '#/components/responses/BadRequest' },
            '401': { $ref: '#/components/responses/Unauthorized' },
            '404': {
              description: 'No workspace member matched the user parameter.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/member-day-activity': {
        get: {
          tags: ['Members'],
          summary: 'Get member day activity',
          description:
            'Returns one matched member and their time entries for a workspace-local date. Use the user query parameter with an email address or display name. If date is omitted, the workspace-local current date is used.',
          security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
          parameters: [
            {
              name: 'user',
              in: 'query',
              required: true,
              schema: { type: 'string' },
              description: 'Member email address or display name search.',
            },
            {
              name: 'date',
              in: 'query',
              schema: { type: 'string', format: 'date' },
              description:
                'Workspace-local date in YYYY-MM-DD format. Defaults to today.',
            },
          ],
          responses: {
            '200': {
              description:
                'Member day activity with first time-in, last time-out, and entries.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { data: { type: 'object' } },
                    required: ['data'],
                  },
                },
              },
            },
            '400': { $ref: '#/components/responses/BadRequest' },
            '401': { $ref: '#/components/responses/Unauthorized' },
            '404': {
              description: 'No workspace member matched the user parameter.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/clients': listPath({
        summary: 'List clients',
        description:
          'Lists clients in the API key workspace. Filter by status and search across name.',
        tag: 'Catalogs',
        sortBy: ['name', 'status', 'createdAt', 'updatedAt'],
        extraParameters: [
          {
            name: 'status',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
            },
            description: 'Filter by client status.',
          },
        ],
      }),
      '/api/v1/projects': listPath({
        summary: 'List projects',
        description:
          'Lists projects in the API key workspace. Filter by client or archived state, and search across name.',
        tag: 'Catalogs',
        sortBy: ['name', 'clientId', 'archived', 'createdAt', 'updatedAt'],
        extraParameters: [
          idFilter('clientId', 'Filter by client id.'),
          booleanFilter('archived', 'Filter by archived state.'),
        ],
      }),
      '/api/v1/tasks': listPath({
        summary: 'List tasks',
        description:
          'Lists project tasks in the API key workspace. Filter by project or archived state, and search across name.',
        tag: 'Catalogs',
        sortBy: ['name', 'projectId', 'archived', 'createdAt', 'updatedAt'],
        extraParameters: [
          idFilter('projectId', 'Filter by project id.'),
          booleanFilter('archived', 'Filter by archived state.'),
        ],
      }),
      '/api/v1/tags': listPath({
        summary: 'List tags',
        description:
          'Lists tags in the API key workspace. Filter by archived state and search across name.',
        tag: 'Catalogs',
        sortBy: ['name', 'archived', 'createdAt', 'updatedAt'],
        extraParameters: [
          booleanFilter('archived', 'Filter by archived state.'),
        ],
      }),
      '/api/v1/departments': listPath({
        summary: 'List departments',
        description:
          'Lists departments in the API key workspace. Search across name.',
        tag: 'Catalogs',
        sortBy: ['name', 'createdAt', 'updatedAt'],
      }),
      '/api/v1/time-entries': listPath({
        summary: 'List time entries',
        description:
          'User JWTs return only the JWT owner’s entries across ACTIVE workspace memberships, with per-workspace/day summaries independent of pagination. Defaults to today in each workspace timezone; date selects a local day, or paired offset startDate/endDate select a half-open interval of up to 31 days. Overnight entries overlap the interval; summary times/durations are clipped and running timers use generatedAt. Empty days are included. User-supplied IDs cannot widen identity or membership access. API keys/developer JWTs retain the original workspace-scoped response and startedAt-based inclusive date filters; personal-only userId, workspaceId and date are rejected for those credentials.',
        tag: 'Time Tracking',
        forbidden: true,
        responseSchema: {
          anyOf: [
            { $ref: '#/components/schemas/TimeEntriesListResponse' },
            { $ref: '#/components/schemas/PersonalTimeEntriesResponse' },
          ],
        },
        sortBy: ['startedAt', 'createdAt', 'updatedAt', 'durationSeconds'],
        extraParameters: [
          {
            name: 'cursor',
            in: 'query',
            schema: { type: 'string', maxLength: 500 },
            description:
              'API key or developer JWT only: pagination.nextCursor from the previous response. Faster than page for long lists. Keep the same filters, sortBy and sortDir, and do not combine with page.',
          },
          {
            name: 'userId',
            in: 'query',
            schema: { type: 'string', maxLength: 255 },
            description:
              'User JWT only: optional confirmation of the JWT owner. A different user returns 403.',
          },
          idFilter(
            'workspaceId',
            'User JWT only: narrow to an ACTIVE workspace membership owned by the JWT user; otherwise 403.',
          ),
          {
            name: 'date',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description:
              'User JWT only: workspace-local day; mutually exclusive with startDate/endDate.',
          },
          idFilter(
            'memberId',
            'Filter by workspace member id. User JWTs accept only an ACTIVE membership belonging to their owner in the selected scope.',
          ),
          idFilter('projectId', 'Filter by project id.'),
          idFilter('taskId', 'Filter by task id.'),
          booleanFilter('billable', 'Filter by billable state.'),
          booleanFilter(
            'running',
            'Filter by running state (endedAt is null).',
          ),
          {
            name: 'startDate',
            in: 'query',
            schema: { type: 'string', format: 'date-time' },
            description:
              'User JWT: inclusive interval start, paired with endDate, with an explicit offset. Service credentials: optional lower bound for startedAt.',
          },
          {
            name: 'endDate',
            in: 'query',
            schema: { type: 'string', format: 'date-time' },
            description:
              'User JWT: exclusive interval end, paired with startDate; range must be positive and at most 31 days. Service credentials: optional inclusive upper bound for startedAt.',
          },
        ],
      }),
    },
  }
}
