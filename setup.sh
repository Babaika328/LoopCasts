#!/usr/bin/env bash
# One-command bootstrap for a fresh machine (Ubuntu / WSL2 / macOS / Linux).
# Clones stay secret-free: generates local .env files, starts DDEV + n8n, loads the schema,
# seeds the local dev accounts (1/1 admin, 2/2 member, 3/3 staff), and checks every service.
set -euo pipefail
cd "$(dirname "$0")"

for cmd in docker ddev openssl python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required command: $cmd (see docs/new_machine.md)"
    exit 1
  fi
done

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop first, then re-run: bash setup.sh"
  exit 1
fi

if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

if [ ! -f n8n/.env ]; then
  echo "N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)" > n8n/.env
  echo "Created n8n/.env with a fresh local encryption key"
fi

bash start.sh

echo
echo "Loading database schema and seeding local dev accounts (1/1 admin, 2/2 member, 3/3 staff) ..."
ddev mysql < db/schema.sql
ddev exec php cli/create-admin.php --seed-dev

echo
bash check.sh

echo
echo "=== Setup complete ==="
echo "  Website:        https://loopcasts.ddev.site"
echo "  Admin Panel:    https://loopcasts.ddev.site/admin/        (admin: 1/1 · staff: 3/3)"
echo "  Demo Studio:    https://loopcasts.ddev.site/admin/dev.php"
echo "  Support Kanban: https://loopcasts.ddev.site/admin/kanban.php"
echo "  Member Portal:  https://loopcasts.ddev.site/members/      (member: 2/2)"
echo "  Mailpit Inbox:  https://loopcasts.ddev.site:8026"
echo "  Database (PMA): https://loopcasts.ddev.site:8037"
echo "  n8n Workflows:  http://localhost:5678"
echo "  Hermes UI:      http://127.0.0.1:9119                     (optional: hermes dashboard)"
echo
echo "First time on this machine? Finish n8n in 2 minutes:"
echo "  1. Open http://localhost:5678 and create your local owner account."
echo "  2. Import all workflows in n8n/workflows/: error-alert.json, payment-paid-to-order.json, renewal-reminders.json, version-watchdog.json, support-triage.json."
echo "  3. Set the credentials (see docs/new_machine.md) and publish the workflows."
echo "  4. Verify everything end-to-end: bash test.sh"
