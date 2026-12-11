FROM node:22.23.5-alpine3.25 AS builder
RUN corepack enable && corepack prepare pnpm@11.0.0 --activate
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @hono-elplus-admin/admin-web build
RUN pnpm --filter @hono-elplus-admin/all build

FROM node:22.23.5-alpine3.25 AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps ./apps
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/scripts/load-env.mjs ./scripts/load-env.mjs
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/ready',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" || exit 1
CMD ["node", "--import", "tsx", "apps/all/src/bootstrap.ts"]
