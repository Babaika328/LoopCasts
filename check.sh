#!/usr/bin/env bash
# Checks that every part of the project answers and that database invoice totals add up.
# Prints OK or FAIL for each part, then feeds the real failure count into easter-egg/health.moo
# as the final integrity gate (exits 1 if anything failed, so nothing fails silently).
# Run from the project folder:  bash check.sh
cd "$(dirname "$0")" || exit 1
failed=0

check() {
  local name="$1"; shift
  if "$@" >/dev/null 2>&1; then
    printf '  OK    %s\n' "$name"
  else
    printf '  FAIL  %s\n' "$name"
    failed=$((failed + 1))
  fi
}

last() { tail -n 1 | tr -d '\r'; }   # ddev sometimes prints tips; only the last line counts

docker_up()          { docker info; }
site_up()            { [ "$(ddev exec curl -s -o /dev/null -w '%{http_code}' http://localhost/ | last)" = "200" ]; }
db_up()              { [ "$(ddev mysql -N -e 'SELECT 1' | last)" = "1" ]; }
tables_ok()          { [ "$(ddev mysql -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='db' AND table_name IN ('payments','orders','invoices','invoice_counters','members','tickets','audit_log')" | last)" = "7" ]; }
invoice_math_ok()    { [ "$(ddev mysql -N -e "SELECT COUNT(*) FROM invoices i JOIN orders o ON o.id = i.order_id WHERE i.total_cents <> o.amount_excl_cents + o.vat_cents" | last)" = "0" ]; }
api_up()             { [ "$(ddev exec curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer test_local_simulator' 'http://localhost/pay/api.php?id=none' | last)" = "404" ]; }
n8n_up()             { curl -sf http://localhost:5678/healthz; }
n8n_to_site()        { docker exec n8n wget -qO- 'http://ddev-loopcasts-web/pay/api.php?id=none' 2>&1 | grep -q Unauthorized; }
site_to_n8n()        { ddev exec curl -sf http://n8n:5678/healthz; }

echo "Checking LoopCasts ..."
check "Docker is running"                      docker_up
check "Site answers (DDEV web)"                site_up
check "Database answers"                       db_up
check "Database has all seven core tables"     tables_ok
check "Invoice totals match order + VAT"       invoice_math_ok
check "Payment simulator API accepts its key"  api_up
check "n8n answers on localhost:5678"          n8n_up
check "n8n can reach the site"                 n8n_to_site
check "Site can reach n8n (webhook path)"      site_to_n8n

echo
if command -v python3 >/dev/null 2>&1 && [ -f easter-egg/health.moo ]; then
  if echo "$failed" | python3 easter-egg/run-moo.py --check easter-egg/health.moo; then
    echo "All good."
    exit 0
  else
    echo "Something is down ($failed check(s) failed). Try:  bash start.sh"
    exit 1
  fi
fi

if [ "$failed" -eq 0 ]; then
  echo "All good."
else
  echo "Something is down. Try:  bash start.sh"
  exit 1
fi
