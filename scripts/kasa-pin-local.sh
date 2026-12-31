#!/usr/bin/env bash
# Supply a temporary npm directory containing PGlite, playwright-core and Chromium.
set -euo pipefail
[[ $# -eq 1 && -f scripts/kasa-pin-http-test.mjs ]] || {
  echo 'Run from the repository root with the temporary dependency directory.' >&2; exit 1;
}
deps="$(cd "$1" && pwd)"
for port in 4310 4311 4312; do
  if curl --noproxy '*' --silent --max-time 1 "http://127.0.0.1:$port/" -o /dev/null; then
    echo "Port $port is in use." >&2; exit 1;
  fi
done
unset NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY VERCEL_ENV
export NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_KASA_BANK_AUTH_MODE=pin KASA_BANK_AUTH_MODE=pin
export KASA_ORIGIN=http://127.0.0.1:4310 KASA_SUPABASE_URL=http://127.0.0.1:4311 BANK_APP_URL=http://127.0.0.1:4311
export KASA_BOOTSTRAP_OWNER_ID=o KASA_BANK_STORE_ID=s
export KASA_SUPABASE_SERVICE_KEY="$(openssl rand -hex 32)" KASA_PIN_SECRET="$(openssl rand -hex 32)"
export KASA_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" KASA_SYSTEM_ADMIN_SECRET="$(openssl rand -hex 32)"
export BANK_API_KEY="$(openssl rand -hex 32)" CRON_SECRET="$(openssl rand -hex 32)"
export BANK_SUPABASE_URL=http://127.0.0.1:4311 BANK_STORE_ID=s BANK_OWNER_STAFF_ID=o
export BANK_SUPABASE_SERVICE_KEY="$(openssl rand -hex 32)" BANK_SESSION_SECRET="$(openssl rand -hex 32)"
export BANK_CREDENTIAL_SECRET="$(openssl rand -hex 32)"
cp scripts/kasa-pin-test.mjs scripts/kasa-pin-http-test.mjs "$deps/"
node "$deps/kasa-pin-test.mjs"
npm run build
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4310 >"$deps/kasa-server.log" 2>&1 &
server=$!
(cd bank && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4312) >"$deps/bank-server.log" 2>&1 &
bank=$!
trap 'kill "$server" "$bank" 2>/dev/null || true' EXIT
for _ in {1..20}; do
  if curl --noproxy '*' -fsS http://127.0.0.1:4310/kasa-dostep -o /dev/null 2>/dev/null; then break; fi
  sleep .3
done
node "$deps/kasa-pin-http-test.mjs"
