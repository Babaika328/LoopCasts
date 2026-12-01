# Running the project on a new machine

Everything that is code lives in git (including minimal `.ddev/config.yaml` and phpMyAdmin add-on files).
Secrets, database rows, n8n login, and `.env` files stay local and are recreated automatically.

## 1. Install once
- **Windows:** Docker Desktop, WSL2 with Ubuntu, `git`, `ddev`, and `python3-pytest` inside Ubuntu.
- **Linux / macOS:** Docker, `git`, `ddev`, and `python3-pytest`.

## 2. One-command bootstrap (inside Linux / WSL2 home folder)
```bash
git clone <your repository url> ~/LoopCasts
cd ~/LoopCasts
bash setup.sh
```
`setup.sh` copies `.env.example` → `.env`, generates a fresh `N8N_ENCRYPTION_KEY` in `n8n/.env`, starts DDEV + n8n, loads `db/schema.sql`, seeds the local dev accounts (**Admin: `1`/`1`**, **Member: `2`/`2`**, **Staff: `3`/`3`**), and runs `bash check.sh`.

### Manual equivalent (if you prefer step-by-step)
```bash
cp .env.example .env
echo "N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)" > n8n/.env
bash start.sh
ddev mysql < db/schema.sql
ddev exec php cli/create-admin.php --seed-dev
```

### Creating custom staff or admin accounts
```bash
ddev exec php cli/create-admin.php marieke@loopcasts.be "Marieke De Smet" admin "Strong-Pass-2026!"
ddev exec php cli/create-admin.php lotte@loopcasts.be "Lotte Janssens" staff "Strong-Pass-2026!"
```

## 3. n8n setup (http://localhost:5678, ~2 minutes)
1. Create the local owner account (stays on this machine).
2. Import every file in `n8n/workflows/` (`Workflows` → `Import from file`):
   - `error-alert.json`
   - `payment-paid-to-order.json`
   - `renewal-reminders.json`
   - `version-watchdog.json`
   - `support-triage.json`
3. Create the credentials (these are the exact names the nodes expect):

| Name | Type | Values |
|---|---|---|
| MySQL account | MySQL | host `ddev-loopcasts-db`, port `3306`, database `db`, user `db`, password `db`, SSL off |
| Payment simulator | Header Auth | name `Authorization`, value `Bearer test_local_simulator` |
| Members API | Header Auth | name `Authorization`, value `Bearer test_local_members` |
| SMTP account | SMTP | host `ddev-loopcasts-web`, port `1025`, SSL off, no user or password |
| MCP API | Header Auth | name `Authorization`, value `Bearer test_local_mcp` |
| Groq API | Header Auth | name `Authorization`, value `Bearer <your GROQ_API_KEY from .env>` |

4. *(Optional Hermes Agent runtime)* Run `bash hermes/install-profiles.sh` where `hermes` is installed to load the 3 isolated profiles (`triage`, `writer`, `finance`).
5. Open each imported workflow, select the credentials above on any node with a warning.
6. In `Payment paid to order`, `Renewal reminders`, `Version & EOL watchdog`, and `Support ticket AI triage`: **Settings → Error Workflow → `Error alert`**.
7. **Publish** the workflows so webhooks and daily/weekly/triage schedules run automatically.

## 4. Verify everything
```bash
bash check.sh                              # all 9 stack & invoice-math checks OK
python3 secret/run-moo.py --self-test      # MOO Belgian OGM Mod-97 self-test
python3 scripts/check-versions.py          # PHP, MariaDB, n8n EOL / update check
bash test.sh --fast                        # site, DB, accounts, admin, contact, security
bash test.sh                               # full suite including n8n + Mailpit emails
```

## 5. Before a live demo on another machine
- Run `bash reset-demo.sh` to clear test rows, then re-seed `1` / `1`:
  `ddev exec php cli/create-admin.php --seed-dev`
- Empty the Mailpit inbox (`ddev mailpit` or `https://loopcasts.ddev.site:8026`).
- Run `bash test.sh` once after importing the n8n workflows on the demo laptop.
- Keep a short screen recording as a backup in case Wi-Fi drops.

## Moving a populated database snapshot (optional)
If you want to bring existing demo rows directly:
```bash
# Old machine:
ddev export-db --file=loopcasts-demo.sql.gz
# New machine (after bash setup.sh):
ddev import-db --file=loopcasts-demo.sql.gz
```
*(Do not commit `*.sql.gz` dumps to git.)*
