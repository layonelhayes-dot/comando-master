#!/usr/bin/env python3
"""Fail-closed secret and environment-file scan for KS-C source snapshots."""
from __future__ import annotations

import argparse
import re
from pathlib import Path

EXCLUDED_DIRS = {
    ".git", "node_modules", "dist", "build", "coverage", ".next",
    ".output", ".turbo", ".venv", "venv", "vendor", "target", "Pods",
}
MAX_FILE_BYTES = 2_000_000
SECRET_PATTERNS = (
    ("SEC002", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{24,}\b")),
    ("SEC001", re.compile(r"\bsk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{24,}\b")),
    ("SEC003", re.compile(r"\bAIza[0-9A-Za-z_-]{30,}\b")),
    ("SEC004", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b")),
    ("SEC005", re.compile(r"\b(?:xai-[A-Za-z0-9_-]{20,}|tvly-[A-Za-z0-9_-]{20,}|vercel_[A-Za-z0-9_-]{20,}|rnd_[A-Za-z0-9_-]{20,})\b")),
    ("SEC006", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("SEC007", re.compile(r"\b(?:sb_secret_|sbp_)[A-Za-z0-9_-]{16,}\b")),
    ("SEC008", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("SEC009", re.compile(r"(?:OPENAI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|DEEPSEEK_API_KEY|XAI_API_KEY|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ACCESS_TOKEN)\s*[:=]\s*['\"]?[A-Za-z0-9._-]{20,}", re.IGNORECASE)),
    ("SEC013", re.compile(r"authorization\s*[:=]\s*['\"]?Bearer\s+[A-Za-z0-9._~+/-]{20,}", re.IGNORECASE)),
    ("SEC016", re.compile(r"(?:_authToken|_password|NODE_AUTH_TOKEN|NPM_TOKEN)\s*[:=]\s*(?!\$\{)[^\s]{12,}", re.IGNORECASE)),
)


def is_environment_secret(path: Path) -> bool:
    name = path.name.lower()
    return (name == ".env" or (name.startswith(".env.") and name != ".env.example"))


def iter_project_files(root: Path):
    for path in root.rglob("*"):
        if any(part in EXCLUDED_DIRS for part in path.relative_to(root).parts):
            continue
        if path.is_symlink():
            yield path, "symlink"
        elif path.is_file():
            yield path, "file"


def scan_project(root: Path) -> list[tuple[str, str]]:
    findings: list[tuple[str, str]] = []
    gitignore_path = root / ".gitignore"
    gitignore = gitignore_path.read_text(encoding="utf-8", errors="replace") if gitignore_path.is_file() else ""
    rules = {line.strip() for line in gitignore.splitlines()}
    if not any(rule in rules for rule in (".env*", ".env.*", ".env")):
        findings.append(("SEC011", ".gitignore"))
    elif "!.env.example" not in rules:
        findings.append(("SEC012", ".gitignore"))

    for path, kind in iter_project_files(root):
        relative = path.relative_to(root).as_posix()
        if kind == "symlink":
            findings.append(("SEC014", relative))
            continue
        if is_environment_secret(path) or path.name.lower() in {"id_rsa", "id_ed25519", "private.key"}:
            findings.append(("SEC010", relative))
            continue
        try:
            if path.stat().st_size > MAX_FILE_BYTES:
                continue
            raw = path.read_bytes()
        except OSError:
            findings.append(("SEC015", relative))
            continue
        if b"\0" in raw:
            continue
        content = raw.decode("utf-8", errors="replace")
        for rule_id, pattern in SECRET_PATTERNS:
            if pattern.search(content):
                findings.append((rule_id, relative))
                break
    return sorted(set(findings))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    args = parser.parse_args()
    root = Path(args.root).resolve()
    if not root.is_dir():
        print("SECURITY BLOCK: project root does not exist.")
        return 2
    findings = scan_project(root)
    if findings:
        for rule_id, relative in findings:
            print(f"SECURITY BLOCK: {rule_id} {relative}")
        print(f"KS-C Security Guard blocked build: {len(findings)} finding(s). Secret values were not printed.")
        return 1
    print("KS-C Security Guard: source snapshot passed secret, environment-file, symlink and .gitignore checks.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
