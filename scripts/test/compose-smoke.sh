#!/usr/bin/env bash
# Acceptance test of the docker-compose stack: builds the images (SMOKE_PULL=1: pulls the
# published NOTIONRAY_VERSION instead) and drives everything
# through the web port, the way a real user would.
set -euo pipefail
cd "$(dirname "$0")/../.."

export NOTIONRAY_PORT="${NOTIONRAY_PORT:-18080}"
export BASE_URL="http://localhost:$NOTIONRAY_PORT"
export GIT_SHA="${GIT_SHA:-$(git rev-parse HEAD 2>/dev/null || echo 000000000000)}"
PROJECT="${COMPOSE_SMOKE_PROJECT:-notionray-smoke}"

dc() { docker compose -p "$PROJECT" "$@"; }

cleanup() {
  local code=$?
  if [ "$code" -ne 0 ]; then
    dc logs --no-color --tail 200 || true
  fi
  # Quiet, so the success line stays the last line of output.
  dc down -v --remove-orphans >/dev/null 2>&1 || true
  exit "$code"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

wait_health() {
  local pattern="$1" body=""
  for _ in $(seq 1 90); do
    body="$(curl -fsS --max-time 10 "$BASE_URL/api/health" 2>/dev/null || true)"
    case "$body" in
      *"$pattern"*) echo "ok: health contains $pattern"; return 0 ;;
    esac
    sleep 2
  done
  echo "last health body: $body" >&2
  exit 1
}

status_of() {
  curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$@"
}

if [ "${SMOKE_PULL:-0}" = 1 ]; then
  dc pull
else
  # A tag of its own, so a local run never replaces the published images on this machine.
  export NOTIONRAY_VERSION="${NOTIONRAY_VERSION:-smoke}"
  dc build
fi
dc up -d --no-build

wait_health '"status":"ok"'
wait_health '"agent":true'

key="$(dc exec -T server node server/dist/cli/taoKey.js --user smoke --admin | tr -d '\r')"
[ -n "$key" ] || fail "taoKey printed no key"
echo "ok: key created"

me_status="$(status_of -H "Authorization: Bearer $key" "$BASE_URL/api/me")"
[ "$me_status" = 200 ] || fail "/api/me returned $me_status"
me_body="$(curl -fsS --max-time 10 -H "Authorization: Bearer $key" "$BASE_URL/api/me")"
case "$me_body" in *'"dubbing":false'*) ;; *) fail "/api/me without dubbing:false: $me_body" ;; esac
echo "ok: /api/me 200, dubbing off"

root_body="$(curl -fsS --max-time 10 "$BASE_URL/")"
case "$root_body" in *'<div id="root">'*) ;; *) fail "/ is not the SPA shell" ;; esac
deep_status="$(status_of "$BASE_URL/some/deep/link")"
[ "$deep_status" = 200 ] || fail "/some/deep/link returned $deep_status"
deep_body="$(curl -fsS --max-time 10 "$BASE_URL/some/deep/link")"
case "$deep_body" in *'<div id="root">'*) ;; *) fail "SPA fallback missing for deep link" ;; esac
echo "ok: SPA shell and fallback"

version_body="$(curl -fsS --max-time 10 "$BASE_URL/version.json")"
case "$version_body" in *'"ok"'*) ;; *) fail "version.json: $version_body" ;; esac
echo "ok: version.json"

asset="$(printf '%s' "$root_body" | grep -oE '/assets/[^"]*\.js' | head -n 1 || true)"
[ -n "$asset" ] || fail "no /assets/*.js in index"
asset_headers="$(curl -fsS --max-time 10 -D - -o /dev/null "$BASE_URL$asset")"
case "$asset_headers" in *immutable*) ;; *) fail "asset $asset is not immutable" ;; esac
root_headers="$(curl -fsS --max-time 10 -D - -o /dev/null "$BASE_URL/")"
case "$root_headers" in *no-store*) ;; *) fail "/ is not no-store" ;; esac
echo "ok: cache headers"

p_status="$(status_of "$BASE_URL/p/khong-ton-tai")"
[ "$p_status" = 404 ] || fail "/p/khong-ton-tai returned $p_status (200 means SPA fallback)"
echo "ok: /p unknown slug is 404"

ws_status="$(curl -sS -o /dev/null -w '%{http_code}' --http1.1 --max-time 5 \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H "Origin: $BASE_URL" "$BASE_URL/sync" || true)"
[ "$ws_status" = 101 ] || fail "/sync upgrade returned $ws_status"
echo "ok: /sync upgrade 101"

# docker compose port prints :0 for EXPOSEd ports, so inspect the real bindings.
for s in server db; do
  bindings="$(docker inspect -f '{{json .HostConfig.PortBindings}}' "$(dc ps -q "$s")")"
  [ "$bindings" = '{}' ] || fail "$s publishes ports: $bindings"
done
uid="$(dc exec -T server id -u | tr -d '\r')"
[ "$uid" != 0 ] || fail "server runs as root"
echo "ok: server and db unpublished, server not root"

dc down
dc up -d --no-build
wait_health '"status":"ok"'
again_status="$(status_of -H "Authorization: Bearer $key" "$BASE_URL/api/me")"
[ "$again_status" = 200 ] || fail "key lost after down/up: $again_status"
echo "ok: data survives down/up"

echo "compose smoke: OK"
