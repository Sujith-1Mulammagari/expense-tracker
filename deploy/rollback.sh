#!/usr/bin/env bash
set -euo pipefail

# Redeploys the previous good image tag saved in /opt/expense-tracker/.last_good_tag.

APP_DIR="${APP_DIR:-/opt/expense-tracker}"
LAST_GOOD_FILE="${APP_DIR}/.last_good_tag"
CURRENT_TAG_FILE="${APP_DIR}/.current_tag"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
COMPOSE_PROJ="${COMPOSE_PROJ:-expense-tracker}"

# Ensure the saved tag file exists and is non-empty.
if [ ! -f "${LAST_GOOD_FILE}" ]; then
    echo "ERROR: ${LAST_GOOD_FILE} does not exist. Cannot roll back automatically." >&2
    exit 1
fi

PREV_TAG="$(tr -d '[:space:]' < "${LAST_GOOD_FILE}")"
if [ -z "${PREV_TAG}" ]; then
    echo "ERROR: ${LAST_GOOD_FILE} is empty. Cannot roll back." >&2
    exit 1
fi

# Verify the compose file and target images are available locally.
if [ ! -f "${COMPOSE_FILE}" ]; then
    echo "ERROR: ${COMPOSE_FILE} not found in $(pwd)." >&2
    exit 1
fi

if ! docker image inspect "expense-backend:${PREV_TAG}" >/dev/null 2>&1; then
    echo "ERROR: Image expense-backend:${PREV_TAG} not found locally." >&2
    exit 1
fi

if ! docker image inspect "expense-frontend:${PREV_TAG}" >/dev/null 2>&1; then
    echo "ERROR: Image expense-frontend:${PREV_TAG} not found locally." >&2
    exit 1
fi

echo "==> Rolling back to tag: ${PREV_TAG}"
TAG="${PREV_TAG}" docker compose -p "${COMPOSE_PROJ}" -f "${COMPOSE_FILE}" up -d --remove-orphans
echo "${PREV_TAG}" > "${CURRENT_TAG_FILE}"

# Wait briefly to confirm the rolled-back deployment comes back healthy.
for i in $(seq 1 12); do
    BODY="$(docker compose -p "${COMPOSE_PROJ}" -f "${COMPOSE_FILE}" exec -T backend curl -fsS http://localhost:8080/actuator/health || true)"
    if echo "${BODY}" | grep -q '"status"[[:space:]]*:[[:space:]]*"UP"'; then
        echo "==> Rollback healthy on attempt ${i}: ${BODY}"
        exit 0
    fi
    echo "    Waiting for rollback health (${i}/12)..."
    sleep 5
done

echo "WARNING: Rollback started tag ${PREV_TAG}, but health check did not report UP in 60 seconds." >&2
exit 1
