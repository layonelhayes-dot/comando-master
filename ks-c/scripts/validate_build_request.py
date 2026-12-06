#!/usr/bin/env python3
"""Validate immutable source and app identity inputs for KS-C workflows."""
from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

APP_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$")
REPOSITORY = re.compile(r"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$")
SHA = re.compile(r"^[a-fA-F0-9]{40}$")


def validate_request(repository: str, commit_sha: str, source_path: str, app_name: str, app_id: str) -> dict[str, str]:
    repository = repository.strip()
    commit_sha = commit_sha.strip().lower()
    source_path = source_path.strip() or "."
    app_name = app_name.strip()
    app_id = app_id.strip()
    if not REPOSITORY.fullmatch(repository) or any(part in {".", ".."} for part in repository.split("/")):
        raise ValueError("source_repository deve estar no formato proprietário/nome.")
    if not SHA.fullmatch(commit_sha):
        raise ValueError("source_commit_sha deve ser um SHA Git completo de 40 caracteres.")
    if any(ord(char) < 32 for char in source_path) or source_path != "." and (
        len(source_path) > 200 or source_path.startswith("/") or "\\" in source_path
        or any(part in {"", ".", ".."} for part in source_path.split("/"))
    ):
        raise ValueError("source_path deve ser relativo e não pode conter travessia.")
    if any(ord(char) < 32 for char in app_name) or not 1 <= len(app_name) <= 50:
        raise ValueError("app_name deve conter de 1 a 50 caracteres.")
    if not APP_ID.fullmatch(app_id):
        raise ValueError("application_id deve usar o formato reverso de domínio.")
    return {
        "source_repository": repository,
        "source_commit_sha": commit_sha,
        "source_path": source_path,
        "app_name": app_name,
        "application_id": app_id,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", required=True)
    parser.add_argument("--commit-sha", required=True)
    parser.add_argument("--source-path", default=".")
    parser.add_argument("--app-name", required=True)
    parser.add_argument("--app-id", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    try:
        result = validate_request(args.repository, args.commit_sha, args.source_path, args.app_name, args.app_id)
    except ValueError as exc:
        print(f"KS-C request rejected: {exc}")
        return 1
    Path(args.output).write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path:
        with open(output_path, "a", encoding="utf-8") as output:
            for key, value in result.items():
                output.write(f"{key}={value}\n")
    print("KS-C source repository, immutable SHA, source path and app identity validated.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
