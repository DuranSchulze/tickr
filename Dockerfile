# syntax=docker/dockerfile:1.7
#
# Trackly production image (TanStack Start + Nitro, node-server preset).
#
#   docker build -t trackly .                       # app image (default target)
#   docker build -t trackly-migrate --target migrate .  # one-off drizzle migrations
#
# docker-compose.yml builds both; see docs/self-hosting.md.

ARG NODE_VERSION=22
ARG PNPM_VERSION=10.10.0

# ── base: Node + pnpm ────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS base
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    HUSKY=0 \
    CI=true
RUN npm install -g pnpm@${PNPM_VERSION} && npm cache clean --force
WORKDIR /app

# ── deps: install from the lockfile only ─────────────────────────────────────
# pnpm-workspace.yaml lists `mobile`, so its package.json must exist for the
# frozen lockfile to resolve. Only the web app (`trackly`) is installed.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY mobile/package.json ./mobile/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter trackly

# ── build: produce .output (Nitro node-server) ──────────────────────────────
FROM deps AS build
# Build-time only. VITE_* values are inlined into the browser bundle.
ARG VITE_SENTRY_DSN=""
ARG SENTRY_ORG=""
ARG SENTRY_PROJECT=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    SENTRY_ORG=$SENTRY_ORG \
    SENTRY_PROJECT=$SENTRY_PROJECT \
    NODE_ENV=production \
    NODE_OPTIONS=--max-old-space-size=4096
COPY . .
# VERCEL must stay unset: vite.config.ts then picks Nitro's node-server preset.
# SENTRY_AUTH_TOKEN (source-map upload) is read from a build secret, never baked
# into a layer:  docker build --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN .
RUN --mount=type=secret,id=sentry_auth_token \
    if [ -f /run/secrets/sentry_auth_token ]; then \
      export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)"; \
    fi && \
    unset VERCEL && \
    pnpm build && \
    test -f .output/server/index.mjs

# ── migrate: one-off `drizzle-kit migrate` against $DIRECT_URL ───────────────
FROM deps AS migrate
COPY drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src/db/schema.ts ./src/db/schema.ts
USER node
CMD ["pnpm", "exec", "drizzle-kit", "migrate"]

# ── runtime: just the self-contained Nitro output ────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 3000
# /api/health also runs `select 1`, so "healthy" means the app can reach Postgres.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", ".output/server/index.mjs"]
