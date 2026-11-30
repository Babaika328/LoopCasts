"""Tests for LoopCasts scheduled n8n automations (renewal reminders, EOL version watchdog) and printable invoices."""
import datetime as dt
import json
import re
import subprocess
import uuid
from pathlib import Path

from conftest import MARK, db, insert_order, scalar, site
from members_helpers import logged_in_member
import pytest

pytestmark = pytest.mark.usefixtures("fresh_limits")


ROOT = Path(__file__).resolve().parent.parent


def _run_node_code(code_path: Path, prelude_js: str):
    code = code_path.read_text(encoding="utf-8")
    script = f"{prelude_js}\nconst __run = () => {{\n{code}\n}};\nconsole.log(JSON.stringify(__run()));\n"
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=15)
    assert res.returncode == 0, res.stderr or res.stdout
    return json.loads(res.stdout)


def test_scheduled_workflows_valid_json_and_synced_with_code():
    expectations = [
        (
            ROOT / "n8n/workflows/renewal-reminders.json",
            ROOT / "n8n/code/build-renewal-email.js",
            "Build renewal email",
        ),
        (
            ROOT / "n8n/workflows/version-watchdog.json",
            ROOT / "n8n/code/build-version-alert-email.js",
            "Evaluate versions",
        ),
    ]
    for wf_path, code_path, node_name in expectations:
        wf = json.loads(wf_path.read_text(encoding="utf-8"))
        assert wf["settings"]["errorWorkflow"] == "9c9J6sdTjYE8eAMi", wf_path.name
        nodes = {n["name"]: n for n in wf["nodes"]}
        assert node_name in nodes, f"{node_name} missing from {wf_path.name}"
        assert nodes[node_name]["parameters"]["jsCode"] == code_path.read_text(encoding="utf-8")

        for node in wf["nodes"]:
            creds = node.get("credentials", {})
            if "mySql" in creds:
                assert creds["mySql"]["name"] == "MySQL account"
            if "smtp" in creds:
                assert creds["smtp"]["name"] == "SMTP account"


def test_build_renewal_email_handles_empty_escaping_and_timings():
    code_path = ROOT / "n8n/code/build-renewal-email.js"

    # 0-row / placeholder input produces zero emails (safe short-circuit)
    empty_out = _run_node_code(code_path, "const $input = { all: () => [{ json: {} }] };")
    assert empty_out == []

    sample_prelude = """
    const $input = {
      all: () => [
        { json: { id: 42, email: 'alice@example.test', name: '<script>Alice</script>', access_until: '2026-12-01', days_left: 0 } },
        { json: { id: 43, email: 'bob@example.test', name: 'Bob', access_until: '2026-12-08', days_left: 7 } },
      ],
    };
    """
    out = _run_node_code(code_path, sample_prelude)
    assert len(out) == 2

    first = out[0]["json"]
    assert first["to"] == "alice@example.test"
    assert first["member_id"] == 42
    assert "expires today (01/12/2026)" in first["subject"]
    assert "<script>" not in first["html"]
    assert "&lt;script&gt;Alice&lt;/script&gt;" in first["html"]
    assert "https://loopcasts.ddev.site/order.php?plan=yearly" in first["html"]

    second = out[1]["json"]
    assert second["to"] == "bob@example.test"
    assert "expires in 7 days (08/12/2026)" in second["subject"]


def test_build_version_alert_email_ok_and_alert_modes():
    code_path = ROOT / "n8n/code/build-version-alert-email.js"
    future_eol = (dt.date.today() + dt.timedelta(days=365)).isoformat()
    soon_eol = (dt.date.today() + dt.timedelta(days=20)).isoformat()

    ok_prelude = f"""
    const $ = (name) => ({{
      first: () => ({{
        json:
          name === 'Fetch PHP 8.3 EOL' ? {{ eol: '{future_eol}', latest: '8.3.99' }} :
          name === 'Fetch MariaDB 11.8 EOL' ? {{ eol: '{future_eol}', latest: '11.8.9' }} :
          {{ tag_name: 'n8n@2.43.8' }}
      }})
    }});
    """
    ok_res = _run_node_code(code_path, ok_prelude)
    assert len(ok_res) == 1
    assert ok_res[0]["json"]["hasAlerts"] is False
    assert ok_res[0]["json"]["hasEol"] is False

    warn_prelude = f"""
    const $ = (name) => ({{
      first: () => ({{
        json:
          name === 'Fetch PHP 8.3 EOL' ? {{ eol: '2024-01-01', latest: '8.3.1' }} :
          name === 'Fetch MariaDB 11.8 EOL' ? {{ eol: '{soon_eol}', latest: '11.8.5' }} :
          {{ tag_name: 'n8n@2.50.0' }}
      }})
    }});
    """
    warn_res = _run_node_code(code_path, warn_prelude)
    payload = warn_res[0]["json"]
    assert payload["hasAlerts"] is True
    assert payload["hasEol"] is True
    assert payload["to"] == "alerts@loopcasts.test"
    assert "URGENT: Runtime EOL reached" in payload["subject"]
    assert "2.50.0" in payload["html"]
    assert ">EOL<" in payload["html"]
    assert ">WARN<" in payload["html"]


def test_renewal_reminder_claim_sql_is_idempotent_in_mariadb():
    email = f"{MARK}renew-{uuid.uuid4().hex[:8]}@example.test"
    exec_id_1 = 910001
    exec_id_2 = 910002

    db(
        f"INSERT INTO members (email, name, role, access_until) "
        f"VALUES ('{email}', 'Renewal Tester', 'member', DATE_ADD(CURDATE(), INTERVAL 5 DAY))"
    )
    try:
        member_id = int(scalar(f"SELECT id FROM members WHERE email = '{email}'"))
        claim_sql = (
            "UPDATE members "
            "SET renewal_reminded_until = access_until, "
            "    renewal_claim_execution = {eid} "
            "WHERE id = {mid} "
            "  AND access_until BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 14 DAY) "
            "  AND email LIKE '%@%' "
            "  AND (renewal_reminded_until IS NULL OR renewal_reminded_until < access_until)"
        )
        fetch_sql = (
            "SELECT id, email FROM members "
            "WHERE id = {mid} AND renewal_claim_execution = {eid} AND renewal_reminded_until = access_until"
        )

        # First scheduled run claims and returns the expiring member once
        db(claim_sql.format(eid=exec_id_1, mid=member_id))
        first_rows = db(fetch_sql.format(eid=exec_id_1, mid=member_id))
        assert len(first_rows) == 1

        # Second scheduled run the next morning must NOT claim the same period again
        db(claim_sql.format(eid=exec_id_2, mid=member_id))
        second_rows = db(fetch_sql.format(eid=exec_id_2, mid=member_id))
        assert second_rows == []
    finally:
        db(f"DELETE FROM members WHERE email = '{email}'")


def test_printable_invoice_and_demo_video_player_markup():
    css = (ROOT / "site/style.css").read_text(encoding="utf-8")
    assert "print-color-adjust: exact" in css
    assert "@page" in css

    email, jar = logged_in_member(plan="yearly")
    status, _, courses_html = site("GET", "/members/courses.php", jar=jar)
    assert status == 200
    assert 'data-demo-player' in courses_html
    assert 'class="demo-video-canvas"' in courses_html
    assert 'data-player-scrub' in courses_html
    assert 'data-player-speed' in courses_html
    assert 'data-player-fullscreen' in courses_html

    order_id = int(scalar(f"SELECT id FROM orders WHERE email = '{email}' ORDER BY id DESC LIMIT 1"))
    inv_num = db(f"CALL create_invoice({order_id}, 9997)")[-1]
    try:
        inv_status, _, inv_html = site("GET", f"/members/invoice.php?n={inv_num}", jar=jar)
        assert inv_status == 200
        assert 'class="brand-mark"' in inv_html
        assert "PAID ONLINE" in inv_html
        assert re.search(r"\+\+\+\d{3}/\d{4}/\d{5}\+\+\+", inv_html)
    finally:
        db(f"DELETE FROM invoices WHERE invoice_number = '{inv_num}'")
        db("DELETE FROM invoice_counters WHERE year = 9997")
