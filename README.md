# LoopCasts automation project

Automation Tools course project — LoopCasts BV, a small Ghent company selling video
trainings about automation. Order-to-cash automation built on n8n, plus a rebuilt website,
members area, GDPR self-service profile, and role-based Admin Panel.

## Status

Active build — core order-to-cash and admin workflows implemented:
- Marketing homepage (`site/index.html`) + order form (`site/order.php`) with EU VAT reverse-charge rules.
- Mollie-compatible payment simulator (`site/pay/`) with fetch-to-confirm API and double-webhook testing.
- n8n workflows (`n8n/workflows/`): `Payment paid to order` (order recording, gap-free invoice numbering, welcome/invoice emails) and `Error alert`.
- Members area (`site/members/`): bcrypt auth, one-time set/reset password links, printable invoices, human-readable GDPR export (`.html` + optional `.json`), cancel/delete ticket requests.
- Role-based Admin Panel (`site/admin/`): `staff` and `admin` roles, 5-KPI dashboard, searchable/paginated Orders, Members, Invoices, manual Extend/Revoke access with mandatory reason, Monthly Revenue + CSV export, Support Tickets queue + approval/send, and Audit Log viewer.
- Automated test suite (`tests/`) + MOO language health-check easter egg (`easter-egg/`).

See `pre-build-plan.md` for the evidence, priorities, scope decisions, and next-phase AI (Hermes + MCP) architecture.

## What's in this repo

- `.ddev/config.yaml` (+ phpMyAdmin add-on) — reproducible DDEV environment (generated files and certs are excluded by `.ddev/.gitignore`).
- `site/` — web application (static homepage, PHP order/checkout/members/admin).
- `cli/` — CLI-only administration tools (`cli/create-admin.php`).
- `db/schema.sql` — MariaDB schema + `create_invoice()` stored procedure.
- `n8n/` — Docker Compose setup, workflow JSON exports, code helpers, and prompts.
- `tests/` — pytest integration and security test suite.
- `easter-egg/` — MOO (COW) esoteric language health-check ping (`health.moo` + `run-moo.py`).
- `docs/` — architecture decisions (`docs/decisions.md`) and new-machine setup (`docs/new_machine.md`).
- `handbook-pdf/` — the company's internal handbook (7 chapters), read-only reference.
- `samples/` — small decoded examples of the messy spreadsheet data (colour-coding key etc).
- `pre-build-plan.md` — the actual plan: priorities, evidence, scope, open questions.

## What's deliberately NOT in this repo

Bulk raw data (all order/support emails, all invoice PDFs, the full newsletter list,
the Vimeo export, the bank export) and anything secret (passwords file, DB credentials,
the SQL dump, `.env` files, generated `.ddev` certs/compose files) are excluded via `.gitignore` and `.ddev/.gitignore`.

## Quick start

Needs Docker Desktop running, plus WSL2/Ubuntu with DDEV on Windows (or Docker + DDEV on Linux/macOS). From the project folder:

```bash
bash start.sh        # starts the site, database and n8n, then checks that all of it answers
bash check.sh        # OK / FAIL for every part, exit code 1 if something is down
bash test.sh         # automatic tests: form, payment, webhook, order table, admin (--fast skips the n8n ones)
bash stop.sh         # stops everything, data is kept
bash backup.sh       # dumps the database and proves the dump can be restored
bash reset-demo.sh   # clears the test data before a demo (asks first)
```

### Setting up on a new machine

Only minimal `.ddev/` configuration files (`.ddev/config.yaml` and the phpMyAdmin add-on metadata/compose files) are committed in git; `.ddev/.gitignore` keeps local certs, Traefik routes, and generated Docker Compose files untracked. On a fresh clone, follow [`docs/new_machine.md`](docs/new_machine.md):

```bash
echo "N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)" > n8n/.env
bash start.sh
ddev mysql < db/schema.sql
ddev exec php cli/create-admin.php --seed-dev
```

- Site: https://loopcasts.ddev.site
- Admin Panel: https://loopcasts.ddev.site/admin/
- n8n: http://localhost:5678
- Database schema: `db/schema.sql`, load with `ddev mysql < db/schema.sql`
- `.env` files hold secrets locally and are never committed. Copy `.env.example` (root) and `n8n/env.example` to `.env` / `n8n/.env` and fill in your own values.

### Admin Panel & Dev Admin Login (`1` / `1`)

For fast local development and testing, seed the dev admin user via CLI:

```bash
ddev exec php cli/create-admin.php --seed-dev
```

This creates/updates a local-only admin account with **Login: `1`** and **Password: `1`** (`role = admin`). It refuses to run if `APP_ENV=production`. For real staff/admin accounts, use:

```bash
ddev exec php cli/create-admin.php admin@example.com "Marieke De Smet" admin "Strong-Pass-2026!"
```

### MOO Language Integrity Gate

Outside the critical checkout/billing runtime path, `bash check.sh` (and `bash test.sh`) feeds the real count of failed stack + MariaDB invoice-math checks into an esoteric **MOO (COW)** program ([`easter-egg/health.moo`](easter-egg/health.moo)) via `oom` to output the final `OK` / `FAIL` gate:

```bash
echo 0 | python3 easter-egg/run-moo.py --check easter-egg/health.moo
```

## Where to start

Read `pre-build-plan.md` first — it has the reasoning behind every decision here,
and `docs/new_machine.md` for step-by-step installation on a fresh machine.
