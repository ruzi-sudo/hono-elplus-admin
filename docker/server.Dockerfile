FROM node:22.23.5-alpine3.25 AS base
RUN corepack enable && corepack prepare pnpm@11.0.0 --activate
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/typescript-config/package.json packages/typescript-config/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY . .
# Runtime executes workspace TypeScript; validate it without emitting unused dist files.
RUN pnpm --filter @hono-elplus-admin/server build

FROM node:22.23.5-alpine3.25 AS runner
WORKDIR /app
ENV NODE_ENV=production
USER node
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/server ./apps/server
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/scripts/load-env.mjs ./scripts/load-env.mjs
COPY --from=builder /app/docker/mysql/init.sql ./docker/mysql/init.sql
EXPOSE 8080
CMD ["node", "--import", "tsx", "apps/server/src/bootstrap.ts"]
