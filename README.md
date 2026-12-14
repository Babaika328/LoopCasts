# LoopCasts — Business & AI Automation Platform

End-to-end automation suite built for **LoopCasts BV**, an independent 5-person automation training company in Ghent, Belgium.

It replaces manual spreadsheets, Friday bank-transfer matching, phpMyAdmin MD5 account creation, manual renewal emails, and unassisted support queues with a verified, containerised stack built on **DDEV (PHP 8.3 + MariaDB 11.8 + Mailpit)**, **n8n**, **Read-Only MCP**, **Hermes Agent + Groq**, and **GitHub Actions CI**.

---

## What This Project Automates

| Area | What We Built | Key Files |
|---|---|---|
| **Public Website & Storefront** | Minimalist responsive website with filterable course catalogue, interactive 4-step automation walkthrough, live VAT preview (`21%` BE vs `0%` EU B2B reverse charge), and Mollie-compatible hosted checkout simulator. | `site/index.html`, `site/order.php`, `site/pay/` |
| **Order-to-Cash Pipeline** | Event-driven n8n workflow triggered by ID-only webhooks with fetch-to-confirm Bearer verification, `UNIQUE(payment_id)` idempotency, transactional gap-free Belgian invoicing (`create_invoice`), Belgian Mod-97 OGM/VCS payment references, and single-send email locking. | `n8n/workflows/payment-paid-to-order.json`, `db/schema.sql`, `site/lib/invoice.php` |
| **Member Portal & Privacy** | bcrypt authentication, single-use SHA-256 password setup/reset tokens, interactive course video library (with per-course unlock upsell), printable VAT invoices with scannable **Belgian EPC SEPA QR** codes, readable HTML/JSON GDPR export, and public support form. | `site/members/`, `site/lib/qr.php`, `site/contact.php` |
| **Role-Based Admin Panel & Live Demo Studio** | `staff` / `admin` RBAC, 5-KPI dashboard with actionable **Needs Attention** queue, searchable Orders/Members/Invoices, CSV revenue export, full Audit Log, **Friday KBC Bank CSV OGM Mod-97 Matcher**, and a compact matte-black **Live Demo Studio** with 7 manual step-by-step backend walkthroughs, live stack status rail, and EPC SEPA QR lab. | `site/admin/`, `site/admin/dev.php`, `site/admin/demo-api.php`, `site/lib/kbc_matcher.php` |
| **AI Support Triage, Kanban & MCP** | 3 isolated Hermes profiles (`triage`, `writer`, `finance`) + Groq inference backed by a strict **Read-Only JSON-RPC MCP** server (`/api/mcp.php`, zero PII, mutation refusal `-32601`), deterministic phishing/prompt-injection guardrails, and human-in-the-loop Kanban approval. | `site/api/mcp.php`, `site/admin/kanban.php`, `hermes/`, `n8n/workflows/support-triage.json` |
| **Scheduled Ops & CI Guardrails** | Daily `08:00` renewal reminders (atomic claim lock), weekly Monday `09:00` PHP/MariaDB/n8n EOL watchdog, global `Error Trigger` alerting, MOO Mod-97 verification, and automated GitHub Actions CI. | `n8n/workflows/`, `scripts/check-versions.py`, `secret/`, `.github/workflows/ci.yml` |

---

## Quick Start (Any Machine)

### 1. Prerequisites
- **Docker** (Docker Desktop or Docker Engine)
- **DDEV** (`ddev version`)
- **Python 3** (with `pytest` for running the full automated test suite)
- *Optional for local AI dashboard:* **Hermes Agent** (`hermes` CLI) and a free **Groq API key** in local `.env`

### 2. One-Command Setup
Run inside WSL2, Linux, or macOS:

```bash
bash setup.sh
```

`setup.sh` generates secret-free local `.env` / `n8n/.env` files, starts DDEV + MariaDB + Mailpit + n8n, loads `db/schema.sql`, seeds local dev accounts, and runs `check.sh`.

### 3. Import n8n Workflows (First Run Only)
1. Open **http://localhost:5678** and create your local owner account.
2. Import all five JSON workflows from `n8n/workflows/`:
   - `error-alert.json`
   - `payment-paid-to-order.json`
   - `renewal-reminders.json`
   - `version-watchdog.json`
   - `support-triage.json`
3. Configure the local credentials (MariaDB, Mailpit SMTP, Payment API Bearer, MCP Bearer) and publish the workflows (see [`docs/new_machine.md`](docs/new_machine.md) for exact values).

### 4. Local URLs & Dev Accounts

| Service / Role | URL or Login | Notes |
|---|---|---|
| **Website** | `https://loopcasts.ddev.site` | Storefront, pricing, `/contact.php` |
| **Admin Panel & Demo Lab** | `https://loopcasts.ddev.site/admin/` | Kanban at `/admin/kanban.php`, Demo Lab at `/admin/dev.php` |
| **Member Portal** | `https://loopcasts.ddev.site/members/` | Video library, invoices, GDPR export |
| **Mailpit Inbox** | `https://loopcasts.ddev.site:8026` | Captures all local transactional & alert emails |
| **Database (phpMyAdmin)** | `https://loopcasts.ddev.site:8037` | Direct MariaDB browser (tables, rows, `create_invoice`) |
| **n8n Workflows** | `http://localhost:5678` | Webhooks, schedules, execution history |
| **Hermes Dashboard** *(optional)* | `http://127.0.0.1:9119` | Native Hermes profiles (`triage`, `writer`, `finance`) & board |
| **Dev Logins** *(seeded by `setup.sh`)* | **`1` / `1`** (Admin) · **`2` / `2`** (Member) · **`3` / `3`** (Staff) | Re-seed anytime: `ddev exec php cli/create-admin.php --seed-dev` |

---

## Everyday Commands

```bash
bash start.sh                                  # Start DDEV + n8n and verify health
bash check.sh                                  # Fast 9-point stack health check
bash test.sh                                   # Full 197-test end-to-end pytest suite (--fast skips n8n waits)
bash stop.sh                                   # Stop containers while keeping database & n8n data
bash backup.sh                                 # Dump MariaDB backup and verify restore
bash reset-demo.sh                             # Clear temporary test rows before a live demo
python3 scripts/check-versions.py              # Check PHP, MariaDB & n8n against live EOL/releases
python3 scripts/check-versions.py --offline    # Offline version-pin sanity check
python3 secret/run-moo.py --self-test          # Run 10-case Belgian OGM Mod-97 check in MOO
```

---

## Optional AI Configuration (`.env`)

By default, triage and Finance AI work **completely offline** using a deterministic fallback so the app never crashes without API keys. To enable live LLM inference:

1. Copy `.env.example` to `.env` (already done by `setup.sh`; `.env` is gitignored).
2. Add your Groq API key (`GROQ_API_KEY=...`, default model `qwen/qwen3.8-27b`) and/or point `HERMES_API_URL` at a running Hermes API server (`http://host.docker.internal:8642`).
3. Verify live read-only MCP and AI guardrails directly from **Admin → Demo Lab** (`/admin/dev.php`).

---

## Documentation

- **[Architecture, Automations & Defence Guide (`docs/architecture-and-defense.md`)](docs/architecture-and-defense.md)** — Deep dive into every subsystem (Payments, MCP, Hermes + Groq AI, n8n schedules, failure handling, and why each tool in the stack was chosen).
- **[Scope & Automation Decisions (`docs/decisions.md`)](docs/decisions.md)** — Evidence-based table of what was automated, what was kept human-led, and why.
- **[Fresh Machine Setup Guide (`docs/new_machine.md`)](docs/new_machine.md)** — Step-by-step migration & credential setup checklist.
- **[Pre-Build Analysis (`pre-build-plan.md`)](pre-build-plan.md)** — Baseline evidence, scope decisions, and opportunity log.
