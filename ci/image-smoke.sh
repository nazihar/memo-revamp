#!/usr/bin/env bash
# Image smoke test (E04 test plan T4): runs the built images the way production does — non-root, read-only root
# filesystem, no capabilities — against a throwaway PostgreSQL, then checks the SPA headers and the /api proxy.
#   ci/image-smoke.sh <backend-image> <web-image>
set -euo pipefail
BACKEND_IMAGE=${1:?backend image}
WEB_IMAGE=${2:?web image}
NET=memo-smoke-$$
PG=memo-smoke-pg-$$
BE=memo-smoke-be-$$
WEB=memo-smoke-web-$$
ECHO=memo-smoke-echo-$$
ROOT=$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))  # pwd -W: native path for docker on Git Bash/Windows
rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
MIGRATOR_PW=$(rand); APP_PW=$(rand); SUPER_PW=$(rand)
DISCARD=$(mktemp)  # not /dev/null: native Windows curl cannot open it

cleanup() { rm -f "$DISCARD"; docker rm -f "$WEB" "$WEB-echo" "$ECHO" "$BE" "$PG" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; }
trap cleanup EXIT
hardening=(--read-only --tmpfs /tmp:rw,size=64m --cap-drop ALL --security-opt no-new-privileges)

docker network create "$NET" >/dev/null
docker run -d --name "$PG" --network "$NET" \
  -e POSTGRES_PASSWORD="$SUPER_PW" -e POSTGRES_DB=memo \
  -e MEMO_MIGRATOR_PASSWORD="$MIGRATOR_PW" -e MEMO_APP_PASSWORD="$APP_PW" \
  -v "$ROOT/deploy/db/init:/docker-entrypoint-initdb.d:ro" postgres:18.6 >/dev/null
until docker exec "$PG" pg_isready -U postgres -d memo -q; do sleep 1; done
sleep 2 # init scripts run after the first ready signal

docker run -d --name "$BE" --network "$NET" "${hardening[@]}" \
  -e MEMO_DB_URL="jdbc:postgresql://$PG:5432/memo" \
  -e MEMO_DB_APP_PASSWORD="$APP_PW" -e MEMO_DB_MIGRATOR_PASSWORD="$MIGRATOR_PW" \
  -e MEMO_DATA_KEY="$(rand)$(rand)" \
  "$BACKEND_IMAGE" >/dev/null

docker run -d --name "$WEB" --network "$NET" "${hardening[@]}" \
  --tmpfs /etc/nginx/conf.d:rw,uid=101,gid=101 \
  -e BACKEND_URL="http://$BE:8080" -p 127.0.0.1::8080 "$WEB_IMAGE" >/dev/null
PORT=$(docker port "$WEB" 8080/tcp | head -1 | sed 's/.*://')

fail() { echo "image smoke FAILED: $*" >&2; docker logs "$BE" 2>&1 | tail -40 >&2; docker logs "$WEB" 2>&1 | tail -20 >&2; exit 1; }

for _ in $(seq 1 90); do
  body=$(curl -s "http://127.0.0.1:$PORT/api/v1/health" || true)
  [[ "$body" =~ \"status\":\"(UP|DEGRADED)\" ]] && break
  sleep 2
done
[[ "${body:-}" =~ \"status\":\"(UP|DEGRADED)\" ]] || fail "health via web proxy: ${body:-<none>}"

headers=$(curl -s -D - -o "$DISCARD" "http://127.0.0.1:$PORT/")
grep -qi "^content-security-policy: default-src 'self'" <<<"$headers" || fail "missing CSP on /"
grep -qi "^x-frame-options: DENY" <<<"$headers" || fail "missing X-Frame-Options on /"
grep -qi "^cache-control: no-store" <<<"$headers" || fail "index.html must not be cached"
deep=$(curl -s -o "$DISCARD" -w '%{http_code}' "http://127.0.0.1:$PORT/some/client/route")
[[ "$deep" == 200 ]] || fail "SPA fallback returned $deep"

# Body limits (ADR-0029): the files route takes uploads up to the platform ceiling, every other route stays at 1 MB.
BIG=$(mktemp)
dd if=/dev/zero of="$BIG" bs=1048576 count=5 2>/dev/null
upload=$(curl -s -o "$DISCARD" -w '%{http_code}' -H 'Content-Type: application/octet-stream' --data-binary "@$BIG" \
  "http://127.0.0.1:$PORT/api/v1/files?purpose=smoke")
[[ "$upload" != 413 && "$upload" != 000 ]] || fail "files route refused a 5 MiB body at the proxy ($upload)"
other=$(curl -s -o "$DISCARD" -w '%{http_code}' -H 'Content-Type: application/json' --data-binary "@$BIG" \
  "http://127.0.0.1:$PORT/api/v1/auth/login")
[[ "$other" == 413 ]] || fail "a 5 MiB body to another route must be refused by the proxy (got $other)"
rm -f "$BIG"

# The scheme the edge saw reaches the backend on every API route, or it refuses each phone's signed requests (ADR-0089): the
# web image in front of one that answers with the header it got.
docker run -d --name "$ECHO" --network "$NET" --entrypoint sh "$WEB_IMAGE" -c \
  'echo "server { listen 8080; location / { return 200 \$http_x_forwarded_proto; } }" > /etc/nginx/conf.d/default.conf
   exec nginx -g "daemon off;"' >/dev/null
docker run -d --name "$WEB-echo" --network "$NET" -e BACKEND_URL="http://$ECHO:8080" -p 127.0.0.1::8080 "$WEB_IMAGE" >/dev/null
ECHO_PORT=$(docker port "$WEB-echo" 8080/tcp | head -1 | sed 's/.*://')
scheme() { curl -s --retry 10 --retry-all-errors --retry-delay 1 "http://127.0.0.1:$ECHO_PORT$1" "${@:2}"; }
for path in /api/v1/app/oauth/token /api/v1/files/x /api/v1/live; do
  got=$(scheme "$path" -H 'X-Forwarded-Proto: https')
  [[ "$got" == https ]] || fail "$path: the backend was told '$got' for an https address"
  got=$(scheme "$path" -H 'X-Forwarded-Proto: other')
  [[ "$got" == http ]] || fail "$path: the backend was told '$got' by a caller"
done

[[ $(docker inspect -f '{{.Config.User}}' "$BACKEND_IMAGE") == 65532:65532 ]] || fail "backend must run as uid 65532"
[[ $(docker inspect -f '{{.Config.User}}' "$WEB_IMAGE") == 101 ]] || fail "web must run as uid 101"
echo "image smoke OK: non-root, read-only root FS, no capabilities; health via proxy UP; SPA headers present; the edge's scheme passed on"
