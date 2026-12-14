"""Admin Panel: role-based access control, search & details, extend/revoke with reason, revenue CSV, tickets, audit log, and strict CSP."""
import csv
import io
import re
import urllib.parse
import uuid

import pytest

from conftest import MARK, _run, db, get_csrf, insert_order, new_jar, scalar, site, wait_for_mail
from members_helpers import GOOD, logged_in_member, login, member_for_order

pytestmark = pytest.mark.usefixtures("fresh_limits")


def admin_invoice_for(order_id):
    return db(f"CALL create_invoice({order_id}, 9998)")[-1]


@pytest.fixture(scope="module", autouse=True)
def clean_admin_invoice_counter():
    yield
    db("DELETE FROM invoice_counters WHERE year = 9998")


def create_cli_user(role="admin", email=None, name="Admin Tester", password=GOOD):
    email = email or f"{MARK}{role}-{uuid.uuid4().hex[:8]}@example.test"
    res = _run(["ddev", "exec", "php", "cli/create-admin.php", email, name, role, password])
    assert res.returncode == 0, res.stderr or res.stdout
    return email, password


def login_cli_user(role="admin", email=None, name="Admin Tester", password=GOOD):
    email, pw = create_cli_user(role=role, email=email, name=name, password=password)
    (status, headers, _), jar = login(email, pw)
    assert status == 302 and headers["location"] == "/members/"
    return email, jar


# --- CLI & dev 1/1 account ----------------------------------------------------------------------------------------

def test_cli_refuses_weak_password_unless_allowed():
    res = _run(["ddev", "exec", "php", "cli/create-admin.php", f"{MARK}weak@example.test", "Weak", "admin", "short"])
    assert res.returncode != 0


def test_dev_admin_1_1_can_log_in_and_open_dashboard():
    res = _run(["ddev", "exec", "php", "cli/create-admin.php", "--seed-dev"])
    assert res.returncode == 0, res.stderr or res.stdout
    (status, headers, _), jar = login("1", "1")
    assert status == 302 and headers["location"] == "/members/"
    status, _, body = site("GET", "/admin/", jar=jar)
    assert status == 200
    for heading in ("Active members", "Orders this month", "Revenue this month", "Open tickets", "Attention needed"):
        assert heading in body

    # 2/2 = Demo Member (can open member courses + demo player, forbidden from /admin/)
    (status_m, headers_m, _), jar_m = login("2", "2")
    assert status_m == 302 and headers_m["location"] == "/members/"
    assert site("GET", "/members/courses.php", jar=jar_m)[0] == 200
    assert site("GET", "/admin/", jar=jar_m)[0] == 403

    # 3/3 = Demo Staff (can open /admin/, forbidden from admin-only member mutation)
    (status_s, headers_s, _), jar_s = login("3", "3")
    assert status_s == 302 and headers_s["location"] == "/members/"
    assert site("GET", "/admin/", jar=jar_s)[0] == 200


# --- Access control & RBAC ----------------------------------------------------------------------------------------

@pytest.mark.parametrize("path", [
    "/admin/",
    "/admin/orders.php",
    "/admin/members.php",
    "/admin/invoices.php",
    "/admin/revenue.php",
    "/admin/tickets.php",
    "/admin/kanban.php",
    "/admin/audit.php",
])
def test_admin_pages_redirect_anonymous_and_forbid_regular_members(path):
    status, headers, _ = site("GET", path)
    assert status == 302 and headers["location"] == "/members/login.php"

    _, member_jar = logged_in_member()
    status_m, _, body_m = site("GET", path, jar=member_jar)
    assert status_m == 403 and "Access denied" in body_m


def test_staff_can_view_admin_pages_but_cannot_modify_members():
    _, staff_jar = login_cli_user("staff")
    for path in ("/admin/", "/admin/orders.php", "/admin/members.php", "/admin/invoices.php", "/admin/revenue.php", "/admin/tickets.php", "/admin/kanban.php", "/admin/audit.php"):
        assert site("GET", path, jar=staff_jar)[0] == 200, path

    order_id, target_email = insert_order()
    member_id = scalar(f"SELECT id FROM members WHERE email='{target_email}'") if False else None
    member_for_order(order_id, target_email)
    member_id = scalar(f"SELECT id FROM members WHERE email='{target_email}'")

    csrf = get_csrf("/members/", staff_jar)
    status, _, body = site("POST", f"/admin/member.php?id={member_id}", {
        "csrf": csrf, "id": member_id, "action": "extend", "duration": "1_month", "reason": "Staff trying admin action",
    }, jar=staff_jar)
    assert status == 403 and "Access denied" in body


# --- Orders, Members, Invoices search & details -------------------------------------------------------------------

def test_admin_orders_members_and_invoices_search_and_details():
    admin_email, admin_jar = login_cli_user("admin")
    order_id, cust_email = insert_order(plan="yearly", name="Pieter Claes", company="Claes BV", vat_number="BE0999888777")
    member_for_order(order_id, cust_email)
    inv_num = admin_invoice_for(order_id)
    member_id = scalar(f"SELECT id FROM members WHERE email='{cust_email}'")
    q_email = urllib.parse.quote(cust_email, safe="")

    # Orders search + detail
    status, _, body = site("GET", f"/admin/orders.php?q={q_email}", jar=admin_jar)
    assert status == 200 and f"#{order_id}" in body and inv_num in body
    status, _, detail = site("GET", f"/admin/order.php?id={order_id}", jar=admin_jar)
    assert status == 200 and "Claes BV" in detail and inv_num in detail

    # Members search + detail
    status, _, mlist = site("GET", f"/admin/members.php?q={q_email}", jar=admin_jar)
    assert status == 200 and cust_email in mlist
    status, _, mdet = site("GET", f"/admin/member.php?id={member_id}", jar=admin_jar)
    assert status == 200 and "Extend subscription" in mdet and "Revoke access" in mdet

    # Invoices search + printable detail
    status, _, ilist = site("GET", f"/admin/invoices.php?q={inv_num}", jar=admin_jar)
    assert status == 200 and inv_num in ilist
    status, _, idet = site("GET", f"/admin/invoice.php?n={inv_num}", jar=admin_jar)
    assert status == 200 and f"Invoice {inv_num}" in idet and "Claes BV" in idet


# --- Extend & Revoke with mandatory reason + audit log ------------------------------------------------------------

def test_admin_extend_and_revoke_require_reason_and_write_audit_log():
    admin_email, admin_jar = login_cli_user("admin")
    order_id, cust_email = insert_order(plan="monthly")
    member_for_order(order_id, cust_email)
    member_id = scalar(f"SELECT id FROM members WHERE email='{cust_email}'")
    before = scalar(f"SELECT access_until FROM members WHERE id={member_id}")

    # Blank reason is rejected
    csrf = get_csrf(f"/admin/member.php?id={member_id}", admin_jar)
    status, _, body = site("POST", f"/admin/member.php?id={member_id}", {
        "csrf": csrf, "id": member_id, "action": "extend", "duration": "1_month", "reason": "   ",
    }, jar=admin_jar)
    assert status == 200 and "reason is required" in body
    assert scalar(f"SELECT access_until FROM members WHERE id={member_id}") == before

    # Valid extend updates access_until and writes audit_log
    csrf = get_csrf(f"/admin/member.php?id={member_id}", admin_jar)
    status, _, body = site("POST", f"/admin/member.php?id={member_id}", {
        "csrf": csrf, "id": member_id, "action": "extend", "duration": "3_months", "reason": "Bank transfer received",
    }, jar=admin_jar)
    assert status == 200 and "Subscription extended" in body
    assert scalar(f"SELECT access_until = DATE_ADD('{before}', INTERVAL 3 MONTH) FROM members WHERE id={member_id}") == "1"
    assert scalar(f"SELECT COUNT(*) FROM audit_log WHERE actor_email='{admin_email}' AND action='member_extend' AND target='member:{member_id}' AND details LIKE '%Bank transfer received%'") == "1"

    # Valid revoke sets access_until to yesterday and writes audit_log
    csrf = get_csrf(f"/admin/member.php?id={member_id}", admin_jar)
    status, _, body = site("POST", f"/admin/member.php?id={member_id}", {
        "csrf": csrf, "id": member_id, "action": "revoke", "reason": "Refund issued",
    }, jar=admin_jar)
    assert status == 200 and "Access revoked" in body
    assert scalar(f"SELECT access_until < CURDATE() FROM members WHERE id={member_id}") == "1"
    assert scalar(f"SELECT COUNT(*) FROM audit_log WHERE actor_email='{admin_email}' AND action='member_revoke' AND target='member:{member_id}' AND details LIKE '%Refund issued%'") == "1"


# --- Revenue CSV export -------------------------------------------------------------------------------------------

def test_revenue_page_and_csv_export():
    admin_email, admin_jar = login_cli_user("admin")
    order_id, _ = insert_order(plan="yearly")
    admin_invoice_for(order_id)

    status, _, body = site("GET", "/admin/revenue.php", jar=admin_jar)
    assert status == 200 and "Monthly revenue" in body and "Download CSV" in body

    status, headers, csv_body = site("GET", "/admin/revenue.php?export=csv", jar=admin_jar)
    assert status == 200
    assert "text/csv" in headers.get("content-type", "")
    assert "loopcasts-monthly-revenue.csv" in headers.get("content-disposition", "")
    rows = list(csv.reader(io.StringIO(csv_body)))
    assert rows[0] == ["month", "invoices", "excl_vat_eur", "vat_eur", "total_incl_vat_eur", "belgian_21_invoices", "reverse_charge_invoices"]
    assert len(rows) >= 2
    assert scalar(f"SELECT COUNT(*) FROM audit_log WHERE actor_email='{admin_email}' AND action='revenue_csv_export'") == "1"


# --- Tickets queue & approval -------------------------------------------------------------------------------------

def test_tickets_queue_and_staff_approve_send_reject_close():
    # Member submits cancel request -> lands in tickets queue
    order_id, cust_email = insert_order(plan="yearly")
    cust_jar = member_for_order(order_id, cust_email)
    csrf_c = get_csrf("/members/profile.php", cust_jar)
    site("POST", "/members/profile.php", {"csrf": csrf_c, "action": "cancel", "reason": "Switching tools"}, jar=cust_jar)
    ticket_id = scalar(f"SELECT id FROM tickets WHERE from_email='{cust_email}' ORDER BY id DESC LIMIT 1")

    staff_email, staff_jar = login_cli_user("staff")
    status, _, qbody = site("GET", "/admin/tickets.php", jar=staff_jar)
    assert status == 200 and cust_email in qbody and "Cancel subscription request" in qbody

    # Staff reviews, approves and sends email
    csrf_t = get_csrf(f"/admin/ticket.php?id={ticket_id}", staff_jar)
    status, _, tbody = site("POST", f"/admin/ticket.php?id={ticket_id}", {
        "csrf": csrf_t, "id": ticket_id, "action": "approve_send",
        "reply": "Hi, Marieke cancelled your renewal as requested.",
    }, jar=staff_jar)
    assert status == 200 and "Reply approved and sent" in tbody
    assert scalar(f"SELECT status FROM tickets WHERE id={ticket_id}") == "sent"
    assert scalar(f"SELECT COUNT(*) FROM audit_log WHERE actor_email='{staff_email}' AND action='ticket_sent' AND target='ticket:{ticket_id}'") == "1"

    mails = wait_for_mail(cust_email, "Cancel subscription request")
    assert len(mails) == 1 and "Marieke cancelled your renewal" in mails[0]["text"]

    # Reject / Close
    csrf_t = get_csrf(f"/admin/ticket.php?id={ticket_id}", staff_jar)
    site("POST", f"/admin/ticket.php?id={ticket_id}", {"csrf": csrf_t, "id": ticket_id, "action": "close", "note": "Done"}, jar=staff_jar)
    assert scalar(f"SELECT status FROM tickets WHERE id={ticket_id}") == "closed"


# --- Security: CSRF & CSP / no inline script/style ----------------------------------------------------------------

def test_admin_forms_require_csrf():
    _, admin_jar = login_cli_user("admin")
    order_id, cust_email = insert_order()
    member_for_order(order_id, cust_email)
    member_id = scalar(f"SELECT id FROM members WHERE email='{cust_email}'")
    assert site("POST", f"/admin/member.php?id={member_id}", {"id": member_id, "action": "revoke", "reason": "No CSRF"}, jar=admin_jar)[0] == 400


def test_admin_pages_enforce_strict_csp_and_no_inline_script_or_style():
    _, admin_jar = login_cli_user("admin")
    status, _, dash = site("GET", "/admin/", jar=admin_jar)
    assert status == 200 and 'id="attention"' in dash and 'href="/admin/orders.php' in dash

    _, _, invs = site("GET", "/admin/invoices.php", jar=admin_jar)
    assert '<select name="month"' in invs and 'type="month"' not in invs

    for path in ("/admin/", "/admin/orders.php", "/admin/members.php", "/admin/invoices.php", "/admin/revenue.php", "/admin/tickets.php", "/admin/kanban.php", "/admin/dev.php", "/admin/audit.php"):
        status, headers, body = site("GET", path, jar=admin_jar)
        assert status == 200, path
        csp = headers.get("content-security-policy", "")
        assert "script-src 'self'" in csp and "style-src 'self'" in csp
        assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", body), f"inline script on {path}"
        assert not re.search(r"\sstyle=", body) and "<style" not in body, f"inline style on {path}"


def test_dev_lab_is_admin_only_and_forbids_staff():
    assert site("GET", "/admin/dev.php")[0] == 302
    _, member_jar = logged_in_member()
    assert site("GET", "/admin/dev.php", jar=member_jar)[0] == 403
    _, staff_jar = login_cli_user("staff")
    assert site("GET", "/admin/dev.php", jar=staff_jar)[0] == 403


def test_admin_attention_queue_is_clickable_and_dismissable():
    admin_email, admin_jar = login_cli_user("admin")
    pid = f"tr_test_attn_{uuid.uuid4().hex[:8]}"
    fail_email = f"{MARK}attn-{uuid.uuid4().hex[:6]}@example.test"
    db(
        "INSERT INTO payments (id, status, amount_cents, description, metadata, webhook_url, redirect_url) "
        f"VALUES ('{pid}', 'failed', 18029, 'LoopCasts Yearly test', "
        f"'{{\"email\":\"{fail_email}\"}}', 'http://n8n:5678/webhook/payment', '/order-done.php?id={pid}')"
    )
    try:
        st, _, html = site("GET", "/admin/", jar=admin_jar)
        assert st == 200
        assert f"/pay/checkout.php?id={pid}" in html
        assert "Inspect checkout" in html
        assert "Check orders" in html
        assert 'value="dismiss_failed_payment"' in html

        csrf = get_csrf("/admin/", admin_jar)
        st_dis, _, after = site("POST", "/admin/index.php", {
            "csrf": csrf, "action": "dismiss_failed_payment", "payment_id": pid,
        }, jar=admin_jar)
        assert st_dis == 200 and f"Dismissed failed/expired payment {pid}" in after
        assert f"/pay/checkout.php?id={pid}" not in after
        assert scalar(f"SELECT status FROM payments WHERE id='{pid}'") == "canceled"
        assert scalar(f"SELECT COUNT(*) FROM audit_log WHERE actor_email='{admin_email}' AND action='payment_dismissed' AND target='payment:{pid}'") == "1"
    finally:
        db(f"DELETE FROM payments WHERE id='{pid}'")
        db(f"DELETE FROM audit_log WHERE target='payment:{pid}'")


def test_ticket_404_and_clean_admin_list_pages():
    _, admin_jar = login_cli_user("admin")
    _, staff_jar = login_cli_user("staff")

    st404, _, html404 = site("GET", "/admin/ticket.php?id=999999&from=kanban", jar=admin_jar)
    assert st404 == 404
    assert "<?php" not in html404
    assert 'class="btn btn-quiet btn-sm" href="/admin/kanban.php"' in html404

    st404_dev, _, html404_dev = site("GET", "/admin/ticket.php?id=999999&from=dev", jar=admin_jar)
    assert st404_dev == 404
    assert 'href="/admin/dev.php">&larr; Back to Demo Lab</a>' in html404_dev

    # Bottom dev-controls boxes are removed from admin list pages (all simulations live in /admin/dev.php)
    for path in ("/admin/", "/admin/orders.php", "/admin/members.php", "/admin/invoices.php", "/admin/tickets.php"):
        st_a, _, html_a = site("GET", path, jar=admin_jar)
        assert st_a == 200 and "dev-controls" not in html_a
        st_s, _, html_s = site("GET", path, jar=staff_jar)
        assert st_s == 200 and "dev-controls" not in html_s
