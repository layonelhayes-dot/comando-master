#!/usr/bin/env python3
"""Build a validated Capacitor Android project with a reduced untrusted-code surface."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import signal
import subprocess
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from validate_capacitor_project import validate_project


def build_environment(base_env: dict[str, str], isolated_home: Path) -> dict[str, str]:
    """Whitelist toolchain variables; never forward runner credentials to project code."""
    isolated_home.mkdir(parents=True, exist_ok=True)
    temp_dir = isolated_home / "tmp"
    gradle_home = isolated_home / "gradle"
    corepack_home = isolated_home / "corepack"
    android_user_home = isolated_home / "android"
    for directory in (temp_dir, gradle_home, corepack_home, android_user_home):
        directory.mkdir(parents=True, exist_ok=True)

    env: dict[str, str] = {
        "PATH": base_env.get("PATH", "/usr/bin:/bin"),
        "HOME": str(isolated_home),
        "USERPROFILE": str(isolated_home),
        "TMPDIR": str(temp_dir),
        "TMP": str(temp_dir),
        "TEMP": str(temp_dir),
        "CI": "true",
        "npm_config_audit": "false",
        "npm_config_fund": "false",
        "npm_config_ignore_scripts": "true",
        "YARN_ENABLE_SCRIPTS": "false",
        "COREPACK_HOME": str(corepack_home),
        "GRADLE_USER_HOME": str(gradle_home),
        "ANDROID_USER_HOME": str(android_user_home),
        "ANDROID_PREFS_ROOT": str(android_user_home),
    }
    for key in ("LANG", "LC_ALL", "ANDROID_HOME", "ANDROID_SDK_ROOT", "JAVA_HOME", "GRADLE_HOME"):
        value = base_env.get(key)
        if value:
            env[key] = value
    return env


def run(
    command: list[str],
    cwd: Path,
    env: dict[str, str],
    timeout_seconds: int,
) -> None:
    """Run one build step with a hard timeout and terminate its process group on expiry."""
    print("+ " + " ".join(command), flush=True)
    process = subprocess.Popen(
        command,
        cwd=cwd,
        env=env,
        stdin=subprocess.DEVNULL,
        start_new_session=(os.name == "posix"),
    )
    try:
        return_code = process.wait(timeout=timeout_seconds)
    except subprocess.TimeoutExpired as exc:
        if os.name == "posix":
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        else:
            process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            if os.name == "posix":
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            else:
                process.kill()
            process.wait()
        raise RuntimeError(
            f"Etapa do build excedeu o limite de {timeout_seconds} segundos e foi encerrada."
        ) from exc
    if return_code != 0:
        raise subprocess.CalledProcessError(return_code, command)


def package_command(manager: str, operation: str) -> list[str]:
    """Install without dependency lifecycle hooks; run only the explicit app build."""
    if operation == "install":
        return {
            "npm": ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
            "pnpm": ["corepack", "pnpm", "install", "--frozen-lockfile", "--ignore-scripts"],
            "yarn": ["corepack", "yarn", "install", "--immutable", "--mode=skip-builds"],
            "bun": ["bun", "install", "--frozen-lockfile", "--ignore-scripts"],
        }[manager]
    if operation == "build":
        return {
            "npm": ["npm", "run", "build"],
            "pnpm": ["corepack", "pnpm", "run", "build"],
            "yarn": ["corepack", "yarn", "run", "build"],
            "bun": ["bun", "run", "build"],
        }[manager]
    raise ValueError(f"Operação de pacote não suportada: {operation}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--repository", required=True)
    parser.add_argument("--commit-sha", required=True)
    parser.add_argument("--app-id", required=True)
    parser.add_argument("--app-name", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--install-timeout", type=int, default=600)
    parser.add_argument("--build-timeout", type=int, default=900)
    parser.add_argument("--gradle-timeout", type=int, default=1200)
    args = parser.parse_args()

    if min(args.install_timeout, args.build_timeout, args.gradle_timeout) <= 0:
        raise ValueError("Os limites de tempo devem ser positivos.")
    root = Path(args.root).resolve()
    metadata = validate_project(root, args.app_id, args.app_name)

    with tempfile.TemporaryDirectory(prefix="ksc-untrusted-build-") as isolated_home_raw:
        env = build_environment(os.environ, Path(isolated_home_raw))
        run(package_command(metadata["packageManager"], "install"), root, env, args.install_timeout)
        run(package_command(metadata["packageManager"], "build"), root, env, args.build_timeout)

        web_dir = (root / metadata["webDir"]).resolve()
        if not web_dir.is_relative_to(root) or not web_dir.is_dir():
            raise RuntimeError("webDir não foi gerado dentro do projeto; build interrompido.")
        android_dir = root / "android"
        if not android_dir.exists():
            run(["npx", "--no-install", "cap", "add", "android"], root, env, 300)
        if android_dir.is_symlink() or not android_dir.is_dir():
            raise RuntimeError("Diretório Android inválido.")
        run(["npx", "--no-install", "cap", "sync", "android"], root, env, 300)
        run(["gradle", "--no-daemon", "assembleDebug"], android_dir, env, args.gradle_timeout)

        apk = android_dir / "app" / "build" / "outputs" / "apk" / "debug" / "app-debug.apk"
        if not apk.is_file() or not zipfile.is_zipfile(apk):
            raise RuntimeError("O build não produziu um APK válido.")
        android_home = Path(env.get("ANDROID_HOME", ""))
        build_tools = sorted((android_home / "build-tools").glob("*")) if android_home.is_dir() else []
        aapt = next((directory / "aapt" for directory in reversed(build_tools) if (directory / "aapt").is_file()), None)
        if aapt is None:
            raise RuntimeError("aapt não encontrado no Android SDK.")
        badging = subprocess.run(
            [str(aapt), "dump", "badging", str(apk)],
            check=True,
            text=True,
            capture_output=True,
            timeout=120,
            env=env,
        ).stdout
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
            "installScripts": "disabled",
            "buildEnvironment": "credential-minimized",
        }
        (output_dir / "ks-c-build-provenance.json").write_text(
            json.dumps(provenance, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(f"KS-C Android APK built and verified. SHA-256: {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
