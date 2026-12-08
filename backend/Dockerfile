# syntax=docker/dockerfile:1
# Seep backend (Fastify + Socket.IO). Build context: the repository root.
#   docker build -f backend/Dockerfile -t seep-backend .

FROM node:24-bookworm-slim AS base
# OpenSSL for Prisma's migration engine; corepack provides the pinned pnpm.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# Optional: trust an extra root CA during the build only (corporate proxy / antivirus TLS inspection):
#   docker build --secret id=extra_ca,src=/path/to/ca.pem ...
# The certificate never reaches the runtime image (it starts from a clean base).
RUN --mount=type=secret,id=extra_ca,required=false \
  if [ -s /run/secrets/extra_ca ]; then \
    cp /run/secrets/extra_ca /usr/local/share/ca-certificates/extra-ca.crt && update-ca-certificates; \
  fi
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/package.json shared/
COPY backend/package.json backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma

# ---- build: full install, bundle server + seed with tsup (shared is bundled in) ----
FROM base AS build
RUN pnpm install --frozen-lockfile --filter "@seep/backend..."
COPY tsconfig.base.json ./
COPY shared shared
COPY backend backend
RUN pnpm --filter @seep/backend build

# ---- migrate: one-shot `prisma migrate deploy` (full toolchain; run before the servers start) ----
FROM build AS migrate
WORKDIR /repo/backend
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# ---- prod-deps: runtime dependencies only (Prisma client runtime, pg, fastify, …; no Prisma CLI) ----
FROM base AS prod-deps
# No lifecycle scripts: the generated Prisma client is already bundled into dist (no `prisma generate` needed).
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter "@seep/backend..."

# ---- runtime ----
FROM node:24-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
WORKDIR /repo
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/backend/node_modules ./backend/node_modules
COPY --from=prod-deps /repo/shared ./shared
COPY --from=build /repo/backend/dist ./backend/dist
COPY backend/package.json ./backend/
WORKDIR /repo/backend
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
# Migrations run in the separate `migrate` target before the servers start (see docker-compose.yml).
CMD ["node", "dist/server.js"]
