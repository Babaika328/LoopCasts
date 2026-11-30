"""MOO (COW) Belgian structured payment reference (OGM / VCS Mod-97) tests."""
import subprocess
import sys

from conftest import _run


def test_moo_ogm_mod97_self_test():
    res = subprocess.run(
        [sys.executable, "easter-egg/run-moo.py", "--self-test"],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert res.returncode == 0, res.stderr
    assert "self-test passed" in res.stdout


def test_moo_ogm_cli_format_and_verify():
    gen = subprocess.run(
        [sys.executable, "easter-egg/run-moo.py", "--ogm", "2026-0042"],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert gen.returncode == 0
    ref = gen.stdout.strip()
    assert ref == "+++202/6000/04236+++"

    ok = subprocess.run(
        [sys.executable, "easter-egg/run-moo.py", "--verify", ref],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert ok.returncode == 0 and ok.stdout.strip() == "VALID"

    bad = subprocess.run(
        [sys.executable, "easter-egg/run-moo.py", "--verify", "+++202/6000/04200+++"],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert bad.returncode == 1 and bad.stdout.strip() == "INVALID"


def test_moo_ogm_matches_php_ogm_reference():
    for inv in ("2026-0001", "2026-0006", "2026-0042"):
        moo_out = subprocess.run(
            [sys.executable, "easter-egg/run-moo.py", "--ogm", inv],
            capture_output=True,
            text=True,
            timeout=15,
        ).stdout.strip()
        php_res = _run(["ddev", "exec", "php", "-r", f"require 'site/lib/invoice.php'; echo ogm_reference('{inv}');"])
        assert php_res.returncode == 0, php_res.stderr
        assert php_res.stdout.strip() == moo_out
