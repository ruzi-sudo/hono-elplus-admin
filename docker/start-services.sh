#!/bin/bash

set -euo pipefail

REDIS_ARGS=(
  --dir /data
  --appendonly yes
  --notify-keyspace-events Ex
  --daemonize yes
  --bind 0.0.0.0
)

if [ -n "${REDIS_PASSWORD:-}" ]; then
  REDIS_ARGS+=(--requirepass "${REDIS_PASSWORD}" --protected-mode yes)
else
  if [ "${NODE_ENV:-development}" = "production" ]; then
    echo "[Redis] REDIS_PASSWORD must be configured in production" >&2
    exit 1
  fi
  REDIS_ARGS+=(--protected-mode no)
fi

redis-server "${REDIS_ARGS[@]}"

exec docker-entrypoint.sh mysqld
