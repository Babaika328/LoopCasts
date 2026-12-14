"""Tests for Belgian EPC SEPA QR codes, KBC CSV OGM Mod-97 matcher, Live Demo Studio API (7 chapters), and Story Mode."""
import json
import re
import subprocess
from pathlib import Path

import pytest

from conftest import _run, db, get_csrf, insert_order, scalar, site
from members_helpers import login, member_for_order

pytestmark = pytest.mark.usefixtures("fresh_limits")
ROOT = Path(__file__).resolve().parent.parent


def _login_dev_admin():
    res = _run(["ddev", "exec", "php", "cli/create-admin.php", "--seed-dev"])
    assert res.returncode == 0, res.stderr or res.stdout
    (status, _, _), jar = login("1", "1")
    assert status == 302
    return jar


def test_epc_sepa_qr_encoder_is_mathematically_valid_iso18004_and_renders_on_invoices():
    """Verify pure PHP ISO 18004 EC-M QR encoder passes Reed-Solomon syndrome=0 & exact round-trip EPC069-12 decode."""
    php_code = """<?php
require "site/lib/qr.php";
$payload = epc_sepa_payload(18029, "+++202/6000/04236+++");
$svg = render_qr_svg($payload);
$m = qr_encode_matrix($payload);
echo json_encode(["payload" => $payload, "svg" => $svg, "m" => $m]);
"""
    out = subprocess.check_output(["ddev", "exec", "php"], input=php_code, text=True)
    d = json.loads(out)
    assert "style=" not in d["svg"] and 'class="epc-qr-svg"' in d["svg"]
    assert 'xmlns="http://www.w3.org/2000/svg"' in d["svg"]
    assert "BE68539007547034" in d["payload"]

    m = d["m"]
    n = len(m)
    assert n == 41  # Version 6-M for 85-byte EPC SEPA payload

    # Verify both format copies agree and specify EC=M (0)
    f1 = 0
    for i in range(6):
        f1 |= (1 if m[i][8] else 0) << i
    f1 |= (1 if m[7][8] else 0) << 6
    f1 |= (1 if m[8][8] else 0) << 7
    f1 |= (1 if m[8][7] else 0) << 8
    for i in range(9, 15):
        f1 |= (1 if m[8][14 - i] else 0) << i
    f1 ^= 0x5412

    f2 = 0
    for i in range(8):
        f2 |= (1 if m[8][n - 1 - i] else 0) << i
    for i in range(8, 15):
        f2 |= (1 if m[n - 15 + i][8] else 0) << i
    f2 ^= 0x5412
    assert f1 == f2
    ec, mask = (f1 >> 13) & 3, (f1 >> 10) & 7
    assert ec == 0 and m[n - 8][8] is True

    # Unmask & check all 4 Reed-Solomon blocks have zero syndrome errors
    is_func = [[False] * n for _ in range(n)]
    for i in range(n):
        is_func[i][6] = is_func[6][i] = True
    for cx, cy in [(3, 3), (n - 4, 3), (3, n - 4)]:
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                if 0 <= cx + dx < n and 0 <= cy + dy < n:
                    is_func[cy + dy][cx + dx] = True
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            is_func[34 + dy][34 + dx] = True
    for i in range(9):
        is_func[i][8] = is_func[8][i] = True
    for i in range(8):
        is_func[8][n - 1 - i] = is_func[n - 1 - i][8] = True

    def unmask(x, y, val):
        inv = [
            (x + y) % 2 == 0, y % 2 == 0, x % 3 == 0, (x + y) % 3 == 0,
            (x // 3 + y // 2) % 2 == 0, (x * y) % 2 + (x * y) % 3 == 0,
            ((x * y) % 2 + (x * y) % 3) % 2 == 0, ((x + y) % 2 + (x * y) % 3) % 2 == 0,
        ][mask]
        return (not val) if inv else val

    bits = []
    right = n - 1
    while right >= 1:
        if right == 6:
            right = 5
        upward = ((right + 1) & 2) == 0
        for vert in range(n):
            y = (n - 1 - vert) if upward else vert
            for j in range(2):
                x = right - j
                if not is_func[y][x]:
                    bits.append(1 if unmask(x, y, m[y][x]) else 0)
        right -= 2

    cws = [sum(bits[i + b] << (7 - b) for b in range(8)) for i in range(0, (len(bits) // 8) * 8, 8)]
    data_blocks = [[cws[i * 4 + b] for i in range(27)] for b in range(4)]
    ec_blocks = [[cws[108 + i * 4 + b] for i in range(16)] for b in range(4)]

    def gfmul(a, b):
        r = 0
        for _ in range(8):
            if b & 1:
                r ^= a
            hi = a & 0x80
            a = (a << 1) & 0xFF
            if hi:
                a ^= 0x1D
            b >>= 1
        return r

    for bi in range(4):
        poly = data_blocks[bi] + ec_blocks[bi]
        alpha = 1
        for _ in range(16):
            val = 0
            for coeff in poly:
                val = gfmul(val, alpha) ^ coeff
            assert val == 0
            alpha = gfmul(alpha, 2)

    flat = [b for blk in data_blocks for b in blk]
    bitstr = "".join(f"{b:08b}" for b in flat)
    mode = int(bitstr[:4], 2)
    clen = int(bitstr[4:12], 2)
    decoded = bytes(int(bitstr[12 + i * 8:20 + i * 8], 2) for i in range(clen)).decode("utf-8")
    assert mode == 4 and decoded == d["payload"]

    # Also verify rendered invoice HTML on both admin and member views AND hosted checkout include crisp CSP-safe EPC QR
    order_id, cust_email = insert_order(plan="yearly")
    inv_num = db(f"CALL create_invoice({order_id}, 9995)")[-1]
    member_jar = member_for_order(order_id, cust_email)
    admin_jar = _login_dev_admin()
    pid = scalar(f"SELECT payment_id FROM orders WHERE id = {order_id}")
    try:
        for path, jar in ((f"/admin/invoice.php?n={inv_num}", admin_jar), (f"/members/invoice.php?n={inv_num}", member_jar)):
            st, _, html = site("GET", path, jar=jar)
            assert st == 200
            assert 'class="invoice-epc-panel"' in html and 'class="epc-qr-svg"' in html
            assert "BE68 5390 0754 7034" in html
            assert not re.search(r"\sstyle=", html)

        # Verify checkout simulator renders real EPC SEPA QR to BE68 5390 0754 7034
        chk_pid = "tr_test_qrchk01"
        db(
            "INSERT INTO payments (id, status, amount_cents, description, metadata, webhook_url, redirect_url) "
            f"VALUES ('{chk_pid}', 'open', 18029, 'LoopCasts Yearly', '{{}}', 'http://n8n:5678/webhook/payment', '/order-done.php?id={chk_pid}') "
            "ON DUPLICATE KEY UPDATE status='open'"
        )
        try:
            st_c, _, chk_html = site("GET", f"/pay/checkout.php?id={chk_pid}")
            assert st_c == 200
            assert 'class="epc-qr-svg"' in chk_html and "BE68 5390 0754 7034" in chk_html
            assert not re.search(r"\sstyle=", chk_html)
        finally:
            db(f"DELETE FROM payments WHERE id = '{chk_pid}'")
    finally:
        db(f"DELETE FROM invoices WHERE invoice_number = '{inv_num}'")
        db("DELETE FROM invoice_counters WHERE year = 9995")


def test_demo_api_rbac_csrf_kbc_matcher_and_all_7_story_chapters():
    """Verify strict RBAC/CSRF on /admin/demo-api.php, KBC Mod-97 CSV matcher, and all 7 live Story Mode chapters."""
    admin_jar = _login_dev_admin()
    (_, _, _), member_jar = login("2", "2")
    (_, _, _), staff_jar = login("3", "3")

    # Access control: anonymous 401, member 403, staff 403, missing CSRF 400
    assert site("POST", "/admin/demo-api.php", {"action": "chapter", "chapter": 1})[0] == 401
    assert site("POST", "/admin/demo-api.php", {"action": "chapter", "chapter": 1}, jar=member_jar)[0] == 403
    assert site("POST", "/admin/demo-api.php", {"action": "chapter", "chapter": 1}, jar=staff_jar)[0] == 403
    assert site("POST", "/admin/demo-api.php", {"action": "chapter", "chapter": 1}, jar=admin_jar)[0] == 400

    # Verify /members/me.php exposes dev-only admin flag safely (zero PII)
    st_me, _, me_raw = site("GET", "/members/me.php", jar=admin_jar)
    assert st_me == 200 and json.loads(me_raw)["admin"] is True
    st_ms, _, ms_raw = site("GET", "/members/me.php", jar=staff_jar)
    assert st_ms == 200 and json.loads(ms_raw)["admin"] is False

    # Verify Live Demo Studio page renders compact manual-only studio (NO sparkles, NO auto-mode, NO cross-page story-tour!), cache-busted assets, visible EPC QR & KBC matcher with strict CSP
    st_dev, headers, dev_html = site("GET", "/admin/dev.php", jar=admin_jar)
    assert st_dev == 200
    assert "sparkle-canvas" not in dev_html
    assert "story-tour.js" not in dev_html and "data-start-full-tour" not in dev_html
    assert "data-demo-play" not in dev_html and "data-demo-pause" not in dev_html and "data-demo-speed" not in dev_html
    assert "/style.css?v=" in dev_html and "/demo-studio.js?v=" in dev_html
    for marker in (
        "data-demo-studio", "data-demo-tab=\"story\"", "data-demo-tab=\"kbc\"", "data-demo-tab=\"tools\"",
        "data-demo-step-counter", "data-demo-prev", "data-demo-next", "data-demo-clean",
        "demo-stage-footer", "class=\"epc-qr-svg\"", "BE68 5390 0754 7034",
        "data-qr-lab", "data-map-node", "data-kbc-matcher", "demo-studio.js",
    ):
        assert marker in dev_html, f"Missing {marker!r} on /admin/dev.php"
    assert not re.search(r"\sstyle=", dev_html) and "<style" not in dev_html

    # Verify static pulsing clock, bottom footer, GPU/RAM optimizations, smooth Demo Studio typing, and full Story Mode removal
    assert not (ROOT / "site/story-tour.js").exists()
    assert "story-tour.js" not in (ROOT / "site/index.html").read_text(encoding="utf-8")
    css_txt = (ROOT / "site/style.css").read_text(encoding="utf-8")
    assert "animation: iconClockBreathe 3.2s" in css_txt
    assert ".demo-stage-footer" in css_txt and ".demo-step-counter" in css_txt and ".demo-type-cursor" in css_txt
    assert "backdrop-filter" not in css_txt
    assert ".tour-cursor" not in css_txt
    motion_js = (ROOT / "site/motion.js").read_text(encoding="utf-8")
    assert "releaseBuffer" in motion_js and "minFrameMs" in motion_js
    assert "loopcasts:tour-pointer" not in motion_js
    assert (ROOT / "secret/run-moo.py").is_file() and not (ROOT / "easter-egg").exists()

    # Dashboard shows Live Demo Studio for admin, hidden for staff
    admin_dash = site("GET", "/admin/", jar=admin_jar)[2]
    staff_dash = site("GET", "/admin/", jar=staff_jar)[2]
    assert "/admin/dev.php" in admin_dash and "data-start-full-tour" not in admin_dash
    assert "/admin/dev.php" not in staff_dash and "data-start-full-tour" not in staff_dash

    csrf = get_csrf("/admin/dev.php", admin_jar)
    try:
        # Live QR preview endpoint works cleanly
        st_qr, _, qr_raw = site("POST", "/admin/demo-api.php", {
            "csrf": csrf, "action": "qr_preview", "invoice_number": "2026-0042", "amount_eur": "180.29",
        }, jar=admin_jar)
        assert st_qr == 200
        qr_json = json.loads(qr_raw)
        assert qr_json["ok"] is True and qr_json["ogm"] == "+++202/6000/04236+++" and 'class="epc-qr-svg"' in qr_json["qr_svg"]

        # Kanban seed + triage endpoint used by 5-min Story Mode works cleanly
        st_kt, _, kt_raw = site("POST", "/admin/demo-api.php", {
            "csrf": csrf, "action": "kanban_seed_triage",
        }, jar=admin_jar)
        assert st_kt == 200
        kt_json = json.loads(kt_raw)
        assert kt_json["ok"] is True and kt_json["nl_ticket_id"] > 0 and kt_json["attack_category"] == "scam_or_spam"

        # Verify list pages honor allowlisted ?from=dev back-navigation cleanly
        st_ord_back, _, ord_back_html = site("GET", "/admin/orders.php?from=dev", jar=admin_jar)
        assert st_ord_back == 200 and 'href="/admin/dev.php">&larr; Back to Demo Lab</a>' in ord_back_html

        # Execute all 7 live Demo Studio steps sequentially
        for ch in range(1, 8):
            st, _, raw = site("POST", "/admin/demo-api.php", {"csrf": csrf, "action": "chapter", "chapter": ch}, jar=admin_jar)
            assert st == 200, f"Chapter {ch} returned {st}: {raw[:300]}"
            data = json.loads(raw)
            assert data["ok"] is True and data["chapter"] == ch
            assert data["active_nodes"] and data["backend_logs"] and data["frontend_story"]
            for lnk in data.get("links") or []:
                if not lnk.get("external"):
                    assert "from=dev" in lnk["href"], f"Chapter {ch} internal link missing from=dev: {lnk}"
            if ch == 2:
                chk_href = next((lnk["href"] for lnk in (data.get("links") or []) if "/pay/checkout.php" in lnk["href"]), "")
                assert chk_href and "from=dev" in chk_href
                st_chk_back, _, chk_back_html = site("GET", chk_href, jar=admin_jar)
                assert st_chk_back == 200 and 'href="/admin/dev.php">&larr; Back to Demo Lab</a>' in chk_back_html
                # Open-redirect protection: arbitrary ?from= URLs are ignored
                evil_href = chk_href.replace("from=dev", "from=https://evil.example")
                st_evil, _, evil_html = site("GET", evil_href, jar=admin_jar)
                assert st_evil == 200 and "evil.example" not in evil_html
            if ch in (2, 3) and data.get("qr_meta"):
                assert 'class="epc-qr-svg"' in data["qr_svg"]
            if ch == 4:
                assert data["payload"]["dup_orders"] <= 1 and data["payload"]["fail_orders"] == 0
            if ch == 5:
                s = data["kbc_result"]["summary"]
                assert s["total"] >= 3 and s["checksum_error"] >= 1 and s["unmatched_no_ref"] >= 1
            if ch == 6:
                assert data["payload"]["attack_ticket"]["category"] == "scam_or_spam"
                assert data["payload"]["mcp_refusal"]["error"]["code"] == -32601

        # Custom KBC CSV upload/paste test (valid Mod-97 checksum vs bad checksum)
        custom_csv = (
            "date;counterparty;iban;amount_eur;reference\n"
            "01/12/2026;Typo Customer;BE45000011112222;180,29;+++202/6000/04237+++\n"
            "01/12/2026;No Ref Customer;BE45000011113333;149.00;hello loopcasts\n"
        )
        st_kbc, _, kbc_raw = site("POST", "/admin/demo-api.php", {
            "csrf": csrf, "action": "kbc_match", "mode": "custom", "csv_text": custom_csv,
        }, jar=admin_jar)
        assert st_kbc == 200
        kbc = json.loads(kbc_raw)
        assert kbc["ok"] is True
        assert kbc["result"]["summary"]["checksum_error"] == 1
        assert kbc["result"]["summary"]["unmatched_no_ref"] == 1
    finally:
        # Clean synthetic demo data via API
        st_cl, _, cl_raw = site("POST", "/admin/demo-api.php", {"csrf": csrf, "action": "cleanup"}, jar=admin_jar)
        assert st_cl == 200 and json.loads(cl_raw)["ok"] is True
        db("DELETE FROM audit_log WHERE action LIKE 'demo_story_%' OR action LIKE 'dev_lab_%'")
