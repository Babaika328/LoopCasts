"""MOO (COW) esoteric language live integrity gate tests."""
import subprocess
import sys


def test_moo_integrity_gate_passes_when_zero_issues():
    res = subprocess.run(
        [sys.executable, "easter-egg/run-moo.py", "--check", "--issues", "0", "easter-egg/health.moo"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    assert res.returncode == 0, res.stderr
    assert "OK" in res.stdout


def test_moo_integrity_gate_fails_when_issues_exist():
    for count in ("1", "3"):
        res = subprocess.run(
            [sys.executable, "easter-egg/run-moo.py", "--check", "easter-egg/health.moo"],
            input=f"{count}\n",
            capture_output=True,
            text=True,
            timeout=10,
        )
        assert res.returncode == 1, res.stdout
        assert "FAIL" in res.stdout
