#!/usr/bin/env python3
"""Check pinned LoopCasts runtime versions (PHP, MariaDB, n8n) against security EOL and latest releases.

Usage:
  python3 scripts/check-versions.py             # checks endoflife.date + GitHub releases
  python3 scripts/check-versions.py --offline   # validates pinned config files without network
  python3 scripts/check-versions.py --json      # JSON report (for n8n scheduled alerts)
"""
import datetime as dt
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def parse_pinned_versions(root: Path = ROOT) -> dict[str, str]:
    ddev_cfg = (root / ".ddev" / "config.yaml").read_text(encoding="utf-8")
    n8n_compose = (root / "n8n" / "docker-compose.yml").read_text(encoding="utf-8")

    php_m = re.search(r'^php_version:\s*"?([0-9]+\.[0-9]+)"?', ddev_cfg, re.M)
    db_type_m = re.search(r'^\s+type:\s*(\S+)', ddev_cfg, re.M)
    db_ver_m = re.search(r'^\s+version:\s*"?([0-9]+\.[0-9]+)"?', ddev_cfg, re.M)
    n8n_m = re.search(r'n8nio/n8n:([0-9]+\.[0-9]+\.[0-9]+)', n8n_compose)

    if not (php_m and db_type_m and db_ver_m and n8n_m):
        raise ValueError("Could not parse pinned versions from .ddev/config.yaml or n8n/docker-compose.yml")

    return {
        "php": php_m.group(1),
        "db_type": db_type_m.group(1),
        "db_version": db_ver_m.group(1),
        "n8n": n8n_m.group(1),
    }


def _fetch_json(url: str) -> object:
    req = urllib.request.Request(url, headers={"User-Agent": "loopcasts-version-check/1.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _check_eol(product: str, cycle: str, today: dt.date) -> dict[str, str]:
    cycles = _fetch_json(f"https://endoflife.date/api/{product}.json")
    match = next((c for c in cycles if str(c.get("cycle")) == cycle), None)
    if not match:
        return {"status": "WARN", "detail": f"cycle {cycle} not found in API"}
    eol_raw = match.get("eol")
    latest = str(match.get("latest", "?"))
    if isinstance(eol_raw, str):
        eol_date = dt.date.fromisoformat(eol_raw)
        days_left = (eol_date - today).days
        if days_left < 0:
            return {"status": "EOL", "latest": latest, "eol": eol_raw, "detail": f"security EOL passed ({eol_raw})"}
        if days_left <= 90:
            return {"status": "WARN", "latest": latest, "eol": eol_raw, "detail": f"EOL in {days_left}d ({eol_raw})"}
        return {"status": "OK", "latest": latest, "eol": eol_raw, "detail": f"supported until {eol_raw} (latest {latest})"}
    if eol_raw is True:
        return {"status": "EOL", "latest": latest, "detail": "marked EOL"}
    return {"status": "OK", "latest": latest, "detail": f"active (latest {latest})"}


def _check_n8n(pinned: str) -> dict[str, str]:
    rel = _fetch_json("https://api.github.com/repos/n8n-io/n8n/releases/latest")
    tag = str(rel.get("tag_name", "")).lstrip("n8n@").lstrip("v")
    if not tag:
        return {"status": "WARN", "detail": "could not read latest n8n release tag"}
    if tag == pinned:
        return {"status": "OK", "latest": tag, "detail": "matches latest release"}
    return {"status": "WARN", "latest": tag, "detail": f"pinned {pinned}, latest is {tag}"}


def main() -> int:
    offline = "--offline" in sys.argv[1:]
    as_json = "--json" in sys.argv[1:]
    pinned = parse_pinned_versions()
    today = dt.date.today()

    report: dict[str, dict[str, str]] = {}
    if offline:
        report = {
            "php": {"pinned": pinned["php"], "status": "OK", "detail": "offline check (pinned)"},
            pinned["db_type"]: {"pinned": pinned["db_version"], "status": "OK", "detail": "offline check (pinned)"},
            "n8n": {"pinned": pinned["n8n"], "status": "OK", "detail": "offline check (pinned)"},
        }
    else:
        for key, fn in (
            ("php", lambda: _check_eol("php", pinned["php"], today)),
            (pinned["db_type"], lambda: _check_eol(pinned["db_type"], pinned["db_version"], today)),
            ("n8n", lambda: _check_n8n(pinned["n8n"])),
        ):
            pin_val = pinned["php"] if key == "php" else (pinned["n8n"] if key == "n8n" else pinned["db_version"])
            try:
                res = fn()
            except (urllib.error.URLError, TimeoutError, ValueError) as exc:
                res = {"status": "WARN", "detail": f"lookup skipped ({exc})"}
            report[key] = {"pinned": pin_val, **res}

    has_eol = any(v.get("status") == "EOL" for v in report.values())
    if as_json:
        print(json.dumps({"checked_at": today.isoformat(), "has_eol": has_eol, "versions": report}, indent=2))
    else:
        for name, info in report.items():
            print(f"  {info['status']:<4}  {name:<8} {info['pinned']:<8} — {info['detail']}")
    return 1 if has_eol else 0


if __name__ == "__main__":
    raise SystemExit(main())
