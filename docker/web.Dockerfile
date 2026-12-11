FROM node:22.23.5-alpine3.25 AS base
RUN corepack enable && corepack prepare pnpm@11.0.0 --activate
WORKDIR /app

FROM base AS builder
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/api/package.json packages/api/
COPY packages/typescript-config/package.json packages/typescript-config/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @hono-elplus-admin/admin-web build

FROM alpine:3.24 AS runner
RUN apk add --no-cache nginx nginx-mod-http-brotli
RUN printf '%s\n' \
  'pid /tmp/nginx.pid;' \
  'error_log /dev/stderr warn;' \
  'load_module /usr/lib/nginx/modules/ngx_http_brotli_filter_module.so;' \
  'load_module /usr/lib/nginx/modules/ngx_http_brotli_static_module.so;' \
  'events {}' \
  'http {' \
  '  error_log /dev/stderr warn;' \
  '  include /etc/nginx/mime.types;' \
  '  default_type application/octet-stream;' \
  '  access_log /dev/stdout;' \
  '  client_body_temp_path /tmp;' \
  '  proxy_temp_path /tmp;' \
  '  fastcgi_temp_path /tmp;' \
  '  uwsgi_temp_path /tmp;' \
  '  scgi_temp_path /tmp;' \
  '  include /etc/nginx/conf.d/*.conf;' \
  '}' > /etc/nginx/nginx.conf \
  && rm /etc/nginx/modules/10_http_brotli.conf
COPY docker/web.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
CMD ["nginx", "-e", "/dev/stderr", "-g", "daemon off; error_log /dev/stderr warn;"]
