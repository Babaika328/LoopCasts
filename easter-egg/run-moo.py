#!/usr/bin/env python3
"""COW (MOO) esoteric language runner for LoopCasts' live stack & invoice integrity gate.

Reads an integer issue count via `oom` (from --issues N or stdin, defaulting to 0):
  - 0 issues -> outputs "OK"   (exit 0 in --check mode)
  - >0 issues -> outputs "FAIL" (exit 1 in --check mode)
"""
import re
import sys
from pathlib import Path

OPCODES = ("moo", "mOo", "moO", "mOO", "Moo", "MOo", "MoO", "MOO", "OOO", "MMM", "OOM", "oom")
TOKEN_RE = re.compile("|".join(OPCODES))


def run_moo(source: str, stdin_ints: list[int] | None = None, max_steps: int = 100_000) -> str:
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

    mem = [0] * 256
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
                mem.extend([0] * 256)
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


def _read_issue_count(args: list[str]) -> tuple[int, list[str]]:
    rest: list[str] = []
    issues: int | None = None
    i = 0
    while i < len(args):
        if args[i] == "--issues" and i + 1 < len(args):
            issues = int(args[i + 1])
            i += 2
        else:
            rest.append(args[i])
            i += 1
    if issues is None and not sys.stdin.isatty():
        raw = sys.stdin.read().strip()
        if raw:
            issues = int(raw.split()[0])
    return (issues if issues is not None else 0), rest


def main() -> int:
    issues, args = _read_issue_count(sys.argv[1:])
    check = "--check" in args
    files = [a for a in args if a != "--check"]
    path = Path(files[0]) if files else Path(__file__).with_name("health.moo")
    output = run_moo(path.read_text(encoding="utf-8"), stdin_ints=[issues])
    verdict = output.strip()
    if check:
        ok = verdict == "OK"
        print(f"MOO integrity gate (issues={issues}): {verdict or 'EMPTY'}")
        return 0 if ok else 1
    sys.stdout.write(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
