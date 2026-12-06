#!/usr/bin/env python3
"""Build a validated Capacitor Android project without exposing source-read credentials."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from validate_capacitor_project import validate_project


def run(command: list[str], cwd: Path, env: dict[str, str]) -> None:
    print("+ " + " ".join(command), flush=True)
    subprocess.run(command, cwd=cwd, env=env, check=True)


def package_command(manager: str, operation: str) -> list[str]:
    if operation == "install":
        return {
            "npm": ["npm", "ci", "--no-audit", "--no-fund"],
            "pnpm": ["corepack", "pnpm", "install", "--frozen-lockfile"],
            "yarn": ["corepack", "yarn", "install", "--immutable"],
            "bun": ["bun", "install", "--frozen-lockfile"],
        }[manager]
    return {
        "npm": ["npm", "run", "build"],
        "pnpm": ["corepack", "pnpm", "run", "build"],
        "yarn": ["corepack", "yarn", "build"],
        "bun": ["bun", "run", "build"],
    }[manager]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--repository", required=True)
    parser.add_argument("--commit-sha", required=True)
    parser.add_argument("--app-id", required=True)
    parser.add_argument("--app-name", required=True)
    parser.add_argument("--output-dir", required=True)
    args = parser.parse_args()

    root = Path(args.root).resolve()
    metadata = validate_project(root, args.app_id, args.app_name)
    env = os.environ.copy()
    env.update({"CI": "true", "npm_config_audit": "false", "npm_config_fund": "false"})

    run(package_command(metadata["packageManager"], "install"), root, env)
    run(package_command(metadata["packageManager"], "build"), root, env)

    web_dir = (root / metadata["webDir"]).resolve()
    if not web_dir.is_relative_to(root) or not web_dir.is_dir():
        raise RuntimeError("webDir não foi gerado dentro do projeto; build interrompido.")
    android_dir = root / "android"
    if not android_dir.exists():
        run(["npx", "--no-install", "cap", "add", "android"], root, env)
    if android_dir.is_symlink() or not android_dir.is_dir():
        raise RuntimeError("Diretório Android inválido.")
    run(["npx", "--no-install", "cap", "sync", "android"], root, env)
    run(["gradle", "--no-daemon", "assembleDebug"], android_dir, env)

    apk = android_dir / "app" / "build" / "outputs" / "apk" / "debug" / "app-debug.apk"
    if not apk.is_file() or not zipfile.is_zipfile(apk):
        raise RuntimeError("O build não produziu um APK válido.")
    android_home = Path(env.get("ANDROID_HOME", ""))
    build_tools = sorted((android_home / "build-tools").glob("*")) if android_home.is_dir() else []
    aapt = next((directory / "aapt" for directory in reversed(build_tools) if (directory / "aapt").is_file()), None)
    if aapt is None:
        raise RuntimeError("aapt não encontrado no Android SDK.")
    badging = subprocess.run([str(aapt), "dump", "badging", str(apk)], check=True, text=True, capture_output=True).stdout
    if f"package: name='{args.app_id}'" not in badging:
        raise RuntimeError("O applicationId do APK não corresponde ao projeto validado.")

    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    destination = output_dir / "app-debug.apk"
    shutil.copy2(apk, destination)
    digest = hashlib.sha256(destination.read_bytes()).hexdigest()
    provenance = {
        "repository": args.repository,
        "commitSha": args.commit_sha.lower(),
        "platform": "android",
        "variant": "debug",
        "applicationId": args.app_id,
        "appName": args.app_name,
        "artifact": destination.name,
        "sha256": digest,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    (output_dir / "ks-c-build-provenance.json").write_text(
        json.dumps(provenance, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"KS-C Android APK built and verified. SHA-256: {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
