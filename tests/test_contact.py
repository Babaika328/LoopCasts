"""Public /contact.php support form: validation, CSRF, XSS escaping, DB ticket creation, and admin visibility."""
import re
import uuid

import pytest

from conftest import MARK, db, get_csrf, new_jar, scalar, site
from test_admin import login_cli_user

pytestmark = pytest.mark.usefixtures("fresh_limits")


def test_contact_page_loads_with_strict_csp_and_no_inline_code():
    status, headers, body = site("GET", "/contact.php")
    assert status == 200 and "Contact support" in body
    assert "script-src 'self'" in headers.get("content-security-policy", "")
    assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", body)
    assert not re.search(r"\sstyle=", body) and "<style" not in body


def test_contact_form_requires_csrf():
    status, _, _ = site("POST", "/contact.php", {
        "name": "Eva", "email": f"{MARK}c@example.test", "category": "other", "subject": "Hi", "message": "Help",
    }, jar=new_jar())
    assert status == 400


def test_contact_form_creates_web_ticket_and_appears_in_admin():
    jar = new_jar()
    csrf = get_csrf("/contact.php", jar)
    email = f"{MARK}contact-{uuid.uuid4().hex[:6]}@example.test"
    status, _, body = site("POST", "/contact.php", {
        "csrf": csrf,
        "name": "Eva Janssens",
        "email": email,
        "category": "invoice_request",
        "subject": "Need VAT number on invoice <script>alert(1)</script>",
        "message": "Could you add BE0123456789?",
    }, jar=jar)
    assert status == 200 and "Message received" in body and "Ticket #" in body
    assert "<script>alert(1)</script>" not in body

    row = db(f"SELECT source, category, status FROM tickets WHERE from_email='{email}'")
    assert row == ["web\tinvoice_request\tnew"]
    assert scalar(f"SELECT COUNT(*) FROM audit_log WHERE action='web_ticket' AND target LIKE 'ticket:%'") != "0"

    _, admin_jar = login_cli_user("staff")
    q_status, _, q_body = site("GET", "/admin/tickets.php?source=web", jar=admin_jar)
    assert q_status == 200 and email in q_body and "<script>alert(1)</script>" not in q_body
