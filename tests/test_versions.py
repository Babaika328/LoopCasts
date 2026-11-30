"""Runtime version & EOL watchdog tests."""
import json
import subprocess
import sys


def test_check_versions_offline_parses_pinned_stack():
    res = subprocess.run(
        [sys.executable, "scripts/check-versions.py", "--offline", "--json"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    assert res.returncode == 0, res.stderr
    data = json.loads(res.stdout)
    assert data["has_eol"] is False
    assert data["versions"]["php"]["pinned"] == "8.3"
    assert data["versions"]["mariadb"]["pinned"] == "11.8"
    assert data["versions"]["n8n"]["pinned"] == "2.43.8"
