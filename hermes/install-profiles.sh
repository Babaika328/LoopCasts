#!/usr/bin/env bash
# Idempotently create & configure the 3 native Hermes Agent v0.23.5 profiles (triage, writer, finance)
# plus the LoopCasts Hermes Kanban board without overwriting existing user auth/API keys.
set -euo pipefail

export PATH="$HOME/.local/bin:$HOME/.hermes/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"
MCP_TOKEN="${LOOPCASTS_MCP_TOKEN:-test_local_mcp}"

declare -A DESCS=(
  ["triage"]="Fast read-only support ticket classifier (category, language, scam/escalation flags; zero tools, zero memory)"
  ["writer"]="Multilingual support reply drafter (NL/EN/FR) using read-only MCP get_ticket_context only; never sends emails"
  ["finance"]="Internal revenue & queue Q&A advisor using read-only aggregate MCP tools (zero PII)"
)

for profile in triage writer finance; do
  PDIR="$HERMES_HOME/profiles/$profile"
  if command -v hermes >/dev/null 2>&1; then
    if [ ! -d "$PDIR" ]; then
      hermes profile create "$profile" --no-skills --no-alias --description "${DESCS[$profile]}" >/dev/null
    else
      hermes profile describe "$profile" "${DESCS[$profile]}" >/dev/null 2>&1 || true
    fi
  else
    mkdir -p "$PDIR"
  fi

  sed "s/Bearer test_local_mcp/Bearer $MCP_TOKEN/g" "$SCRIPT_DIR/profiles/$profile/config.yaml" > "$PDIR/config.yaml"
  cp "$SCRIPT_DIR/profiles/$profile/SOUL.md" "$PDIR/SOUL.md"
  echo "Configured Hermes profile: $profile -> $PDIR"
done

if command -v hermes >/dev/null 2>&1; then
  if ! hermes kanban boards list 2>/dev/null | grep -qw "loopcasts"; then
    hermes kanban boards create loopcasts --name "LoopCasts Support & Operations" >/dev/null 2>&1 || true
    echo "Created Hermes Kanban board: loopcasts"
  fi
fi

echo
echo "Done. Try these checks:"
echo "  hermes profile list"
echo "  hermes -p writer mcp test loopcasts"
echo "  hermes -p finance mcp test loopcasts"
echo "  hermes dashboard --status"
