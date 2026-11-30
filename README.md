# LoopCasts automation project

Automation Tools course project — LoopCasts BV, a small Ghent company selling video
trainings about automation. Order-to-cash automation built on n8n, plus a minimalist interactive
website, members area, GDPR export, public support contact form, and role-based Admin Panel.

## Status

Active build — core order-to-cash, member portal, admin panel, and CI automation implemented:
- **Minimalist Interactive Website (`site/index.html`):** Google Antigravity-inspired white/black presentation layout with typing hero, mouse-reactive Google-spectrum sparkles, filterable course catalogue, interactive 4-step workflow showcase, Ghent team & FAQ accordion.
- **Order & VAT Engine (`site/order.php`, `site/order.js`):** Live Belgian 21% vs EU reverse-charge 0% VAT preview, server-side validation, rate limiting.
- **Payment Simulator (`site/pay/`):** Mollie-compatible hosted checkout with fetch-to-confirm API and double-webhook idempotency testing.
- **n8n Workflows (`n8n/workflows/`):** `Payment paid to order` (order recording, gap-free invoice numbering, Belgian OGM reference, branded HTML+text emails), `Renewal reminders` (daily expiry nudge with claim tracking), `Version & EOL watchdog` (weekly PHP/MariaDB/n8n check), and `Error alert`.
- **Members Area & Support (`site/members/`, `site/contact.php`):** bcrypt auth (`__Host-loopcasts` HTTPS / `loopcasts_http` local HTTP cookies), one-time password links, printable invoices with Belgian OGM/VCS reference, readable `.html` (or `.json`) GDPR export, and public `/contact.php` support tickets.
- **Role-Based Admin Panel (`site/admin/`):** `staff` and `admin` roles, 5-KPI dashboard, searchable Orders/Members/Invoices, Extend/Revoke access with mandatory reason, Monthly Revenue + CSV export, Support Tickets queue + human approval/reply, and Audit Log.
- **CI & Version Watchdog (`.github/workflows/ci.yml`, `scripts/check-versions.py`):** Automated PHP/JS/JSON checks, secret-leak guard, MOO self-test, and weekly PHP/MariaDB/n8n EOL watchdog.
- **MOO Belgian OGM Mod-97 (`easter-egg/`):** Computes and verifies Belgian structured payment references (`+++XXX/XXXX/XXXCC+++`) in the esoteric COW/MOO language.

See `pre-build-plan.md` for the evidence, scope decisions, and next-phase AI (Hermes + MCP) architecture.

## Quick start (any machine)

Clone and run the one-command bootstrap inside Ubuntu/WSL2, Linux, or macOS:

```bash
bash setup.sh
```

Or use the individual scripts:

```bash
bash start.sh        # starts DDEV + n8n and checks all services
bash check.sh        # checks Docker, site, DB, 7 tables, invoice math, and n8n
bash test.sh         # full test suite (--fast skips the n8n tests)
bash stop.sh         # stops everything, keeping data
bash backup.sh       # dumps DB and proves restore works
bash reset-demo.sh   # clears test rows before a demo (asks first)
```

- **Site:** https://loopcasts.ddev.site
- **Support form:** https://loopcasts.ddev.site/contact.php
- **Admin & Member Portal:** https://loopcasts.ddev.site/admin/ & `/members/` (dev logins after `setup.sh` or `ddev exec php cli/create-admin.php --seed-dev`: **`1`/`1`** admin, **`2`/`2`** member, **`3`/`3`** staff)
- **n8n:** http://localhost:5678
- **Full system, MCP, AI, Payment & Defence Guide:** [`docs/architecture-and-defense.md`](docs/architecture-and-defense.md)
- **Pre-build analysis & scope trade-offs:** [`pre-build-plan.md`](pre-build-plan.md)
- **Full multi-machine transition guide:** [`docs/new_machine.md`](docs/new_machine.md)

## MOO Belgian Structured Reference (`OGM / VCS`)

To solve LoopCasts' unreferenced bank-transfer problem (`66%` of KBC payments had no usable reference), `easter-egg/ogm-mod97.moo` implements Belgian **Mod-97** check-digit calculation (`00 -> 97`) in COW/MOO opcodes:

```bash
python3 easter-egg/run-moo.py --ogm 2026-0042             # prints +++202/6000/04236+++
python3 easter-egg/run-moo.py --verify +++202/6000/04236+++ # prints VALID
python3 easter-egg/run-moo.py --self-test                 # runs 10-case verification
```

## Automatic Version & EOL Control

```bash
python3 scripts/check-versions.py            # online check against endoflife.date + GitHub n8n
python3 scripts/check-versions.py --offline  # offline config check
```

## Preparing for Next Phase (Hermes Agent + MCP + AI Support Triage)

Before starting the AI integration phase:
1. Decide LLM provider tier: **Groq API key** (free tier for demo/invented emails, e.g. `qwen/qwen3.8-27b`) and/or local **Ollama** (for zero external PII exposure).
2. Confirm **Hermes Agent** container/runtime availability (Nous Research, OpenAI-compatible port `8642`) on the host machine—or use the n8n AI Agent fallback documented in `pre-build-plan.md`.
3. Import & publish the latest `n8n/workflows/` exports in http://localhost:5678.
