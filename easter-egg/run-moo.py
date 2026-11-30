#!/usr/bin/env python3
"""COW (MOO) runner for LoopCasts' Belgian structured payment reference (OGM / VCS Mod-97).

Reads a 10-digit base from an invoice number (e.g. 2026-0042 -> 2026000042) as five 2-digit
chunks and runs easter-egg/ogm-mod97.moo to compute the Belgian Mod-97 check digits (00 -> 97).
"""
import re
import sys
from pathlib import Path

OPCODES = ("moo", "mOo", "moO", "mOO", "Moo", "MOo", "MoO", "MOO", "OOO", "MMM", "OOM", "oom")
TOKEN_RE = re.compile("|".join(OPCODES))
DEFAULT_MOO = Path(__file__).with_name("ogm-mod97.moo")


def run_moo(source: str, stdin_ints: list[int] | None = None, max_steps: int = 2_000_000) -> str:
    tokens = TOKEN_RE.findall(source)
    jumps: dict[int, int] = {}
    stack: list[int] = []
    for idx, tok in enumerate(tokens):
        if tok == "MOO":
            stack.append(idx)
        elif tok == "moo":
            if not stack:
                raise ValueError(f"Unmatched 'moo' at instruction {idx}")
            start = stack.pop()
            jumps[start] = idx
            jumps[idx] = start
    if stack:
        raise ValueError(f"Unmatched 'MOO' at instruction {stack[-1]}")

    mem = [0] * 64
    ptr = 0
    pc = 0
    steps = 0
    reg: int | None = None
    inputs = list(stdin_ints or [])
    out: list[str] = []

    while pc < len(tokens):
        steps += 1
        if steps > max_steps:
            raise RuntimeError("Execution step limit exceeded")
        op = tokens[pc]
        if op == "moO":
            ptr += 1
            if ptr >= len(mem):
                mem.extend([0] * 64)
        elif op == "mOo":
            ptr = max(0, ptr - 1)
        elif op == "MoO":
            mem[ptr] += 1
        elif op == "MOo":
            mem[ptr] -= 1
        elif op == "Moo":
            if mem[ptr] != 0:
                out.append(chr(mem[ptr] % 256))
        elif op == "OOO":
            mem[ptr] = 0
        elif op == "MMM":
            if reg is None:
                reg = mem[ptr]
            else:
                mem[ptr] = reg
                reg = None
        elif op == "OOM":
            out.append(str(mem[ptr]))
        elif op == "oom":
            mem[ptr] = inputs.pop(0) if inputs else 0
        elif op == "MOO":
            if mem[ptr] == 0:
                pc = jumps[pc]
        elif op == "moo":
            if mem[ptr] != 0:
                pc = jumps[pc]
        pc += 1

    return "".join(out)


def invoice_to_base(invoice_number: str) -> str:
    m = re.fullmatch(r"(\d{4})-(\d{1,6})", invoice_number.strip())
    if not m:
        raise ValueError(f"Invalid invoice number: {invoice_number!r}")
    return m.group(1) + m.group(2).zfill(6)


def mod97_via_moo(base10: str, moo_path: Path = DEFAULT_MOO) -> int:
    if not re.fullmatch(r"\d{10}", base10):
        raise ValueError(f"Expected 10-digit OGM base, got {base10!r}")
    chunks = [int(base10[i : i + 2]) for i in range(0, 10, 2)]
    raw = run_moo(moo_path.read_text(encoding="utf-8"), stdin_ints=chunks).strip()
    return int(raw)


def format_ogm(base10: str, check: int) -> str:
    return f"+++{base10[:3]}/{base10[3:7]}/{base10[7:]}{check:02d}+++"


def verify_ogm(reference: str, moo_path: Path = DEFAULT_MOO) -> bool:
    digits = re.sub(r"\D", "", reference)
    if len(digits) != 12:
        return False
    base10, given = digits[:10], int(digits[10:])
    return mod97_via_moo(base10, moo_path) == given


def self_test(moo_path: Path = DEFAULT_MOO) -> None:
    samples = [
        "2026000001",
        "2026000005",
        "2026000042",
        "2026000071",
        "2026000282",
        "0000000097",  # mod 97 == 0 -> check digits 97
        "2026000057",  # 2026000057 % 97 == 51
        "2026000006",  # 2026000006 % 97 == 0 -> check digits 97!
        "9999999999",
        "1234567890",
    ]
    for base in samples:
        expected = int(base) % 97 or 97
        got = mod97_via_moo(base, moo_path)
        assert got == expected, f"OGM mismatch for {base}: expected {expected}, got {got}"
        ogm = format_ogm(base, got)
        assert verify_ogm(ogm, moo_path), f"verify_ogm failed for {ogm}"
    assert not verify_ogm("+++202/6000/04200+++", moo_path)
    print(f"MOO OGM Mod-97 self-test passed ({len(samples)} references verified).")


def main() -> int:
    args = sys.argv[1:]
    if not args or "--self-test" in args:
        self_test()
        return 0
    if args[0] == "--ogm" and len(args) >= 2:
        base = invoice_to_base(args[1]) if "-" in args[1] else re.sub(r"\D", "", args[1]).zfill(10)
        check = mod97_via_moo(base)
        print(format_ogm(base, check))
        return 0
    if args[0] == "--verify" and len(args) >= 2:
        ok = verify_ogm(args[1])
        print("VALID" if ok else "INVALID")
        return 0 if ok else 1

    path = Path(args[0])
    sys.stdout.write(run_moo(path.read_text(encoding="utf-8")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
