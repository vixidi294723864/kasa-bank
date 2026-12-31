#!/usr/bin/env bash
# Both local builds must be ready. Install the test dependencies in a separate directory.
set -euo pipefail
[[ -n ${1:-} ]] || { echo "Provide the test dependency directory."; exit 1; }
[[ -f bank/package.json && -f scripts/bank-security-e2e.cjs ]] || { echo "Run from the repository root."; exit 1; }
test_directory="$(cd "$1" && pwd)"
for port in 4299 4300 4301; do
  if curl --noproxy '*' --silent --max-time 1 "http://127.0.0.1:$port/" -o /dev/null; then
    echo "Local port $port is already in use."
    exit 1
  fi
done
export NEXT_TELEMETRY_DISABLED=1 BANK_CREDENTIAL_SECRET=$(openssl rand -hex 32) BANK_OPERATOR_SESSION_SECRET=$(openssl rand -hex 32) KASA_ORIGIN=http://127.0.0.1:4301 BANK_ORIGIN=http://127.0.0.1:4300 BANK_SUPABASE_URL=http://127.0.0.1:4299 BANK_SUPABASE_SERVICE_KEY=test-only BANK_STORE_ID=s BANK_OWNER_STAFF_ID=o BANK_APP_URL=http://127.0.0.1:4300
export BANK_SESSION_SECRET=$(openssl rand -hex 32) BANK_ADMIN_PASSWORD=$(openssl rand -hex 16) BANK_API_KEY=$(openssl rand -hex 32) TEST_OPERATOR=$(openssl rand -hex 32)
export BANK_OPERATORS_JSON=$(node -e 'console.log(JSON.stringify({[require("crypto").createHash("sha256").update(process.env.TEST_OPERATOR).digest("hex")]:"manager"}))')
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4301 >/tmp/s-root 2>&1 &
k=$!
(cd bank && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4300) >/tmp/s-bank 2>&1 &
b=$!
trap 'kill "$k" "$b" 2>/dev/null || true' EXIT
export AUDIT_REPO="$PWD"
cp scripts/bank-security-e2e.cjs "$test_directory/bank-security-e2e.cjs"
cd "$test_directory"
sleep 1
timeout 95 node bank-security-e2e.cjs
