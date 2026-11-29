#!/usr/bin/env bash
# Clears the TEST data (payments, orders, invoices, members, tickets, audit log, and login attempts) so a demo starts clean.
# The tables stay, only the rows go.
# Run from the project folder:  bash reset-demo.sh        (asks first)
#                               bash reset-demo.sh --yes  (no question)
cd "$(dirname "$0")" || exit 1

if [ "${1:-}" != "--yes" ]; then
  read -r -p "This deletes ALL payments, orders, invoices, members, tickets and audit logs in the local database. Type yes to continue: " answer
  if [ "$answer" != "yes" ]; then echo "Cancelled."; exit 1; fi
fi

ddev mysql -e "DELETE FROM invoices; DELETE FROM orders; DELETE FROM payments; DELETE FROM invoice_counters; DELETE FROM tickets; DELETE FROM audit_log; DELETE FROM members; DELETE FROM login_attempts; ALTER TABLE orders AUTO_INCREMENT = 1;" \
  && echo "Done. The database is empty and ready for a fresh demo." \
  && echo "To recreate the local dev admin (1 / 1), run: ddev exec php cli/create-admin.php --seed-dev"
