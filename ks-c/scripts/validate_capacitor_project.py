#!/usr/bin/env python3
"""Validate a Capacitor web project before KS-C runs its build scripts."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

APP_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$")


class ProjectValidationError(ValueError):
    pass


def _read_config(root: Path) -> tuple[str, str, str, str]:
    candidates = (
        root / "capacitor.config.json",
        root / "capacitor.config.ts",
        root / "capacitor.config.js",
        root / "capacitor.config.mjs",
    )
    config = next((path for path in candidates if path.is_file()), None)
    if config is None:
        raise ProjectValidationError("capacitor.config.* não encontrado.")
    raw = config.read_text(encoding="utf-8", errors="strict")
    if config.suffix == ".json":
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ProjectValidationError("capacitor.config.json inválido.") from exc
        app_id = parsed.get("appId")
        app_name = parsed.get("appName")
        web_dir = parsed.get("webDir")
        server_config = parsed.get("server") or {}
        if not isinstance(server_config, dict):
            raise ProjectValidationError("server deve ser um objeto de configuração.")
        remote_url = server_config.get("url")
    else:
        def capture(key: str) -> str | None:
            match = re.search(r"\b" + re.escape(key) + r"\s*:\s*['\"]([^'\"]+)['\"]", raw)
            return match.group(1) if match else None
        app_id = capture("appId")
        app_name = capture("appName")
        web_dir = capture("webDir")
        remote_url = bool(re.search(r"\bserver\s*:\s*\{[^}]*\burl\s*:", raw, re.DOTALL))
    if not isinstance(app_id, str) or not APP_ID.fullmatch(app_id):
        raise ProjectValidationError("appId ausente ou inválido na configuração Capacitor.")
    if not isinstance(app_name, str) or not app_name.strip() or len(app_name) > 50:
        raise ProjectValidationError("appName ausente ou inválido na configuração Capacitor.")
    if not isinstance(web_dir, str) or not web_dir.strip():
        raise ProjectValidationError("webDir ausente na configuração Capacitor.")
    web_path = Path(web_dir)
    if web_path.is_absolute() or any(part in {"..", "."} for part in web_path.parts):
        raise ProjectValidationError("webDir deve ser um caminho relativo sem travessia.")
    if remote_url:
        raise ProjectValidationError("server.url remoto não é permitido: o APK deve carregar assets locais.")
    return app_id, app_name, web_dir, str(config.relative_to(root))


def validate_project(root: Path, expected_app_id: str, expected_app_name: str) -> dict[str, Any]:
    root = root.resolve()
    if not root.is_dir():
        raise ProjectValidationError("Diretório do projeto não existe.")
    package_path = root / "package.json"
    if not package_path.is_file():
        raise ProjectValidationError("package.json não encontrado.")
    try:
        package = json.loads(package_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise ProjectValidationError("package.json inválido.") from exc
    if not isinstance(package, dict):
        raise ProjectValidationError("package.json deve conter um objeto.")
    scripts = package.get("scripts") or {}
    if not isinstance(scripts, dict) or not isinstance(scripts.get("build"), str) or not scripts["build"].strip():
        raise ProjectValidationError("O projeto precisa declarar um script build em package.json.")

    lockfiles = {
        "npm": "package-lock.json",
        "pnpm": "pnpm-lock.yaml",
        "yarn": "yarn.lock",
        "bun": "bun.lock",
    }
    manager_field = package.get("packageManager")
    manager = manager_field.split("@", 1)[0] if isinstance(manager_field, str) else ""
    if not manager:
        manager = next((name for name, filename in lockfiles.items() if (root / filename).is_file()), "")
        if not manager and (root / "bun.lockb").is_file():
            manager = "bun"
    if manager not in lockfiles and manager != "bun":
        raise ProjectValidationError("Lockfile reproduzível obrigatório: package-lock.json, pnpm-lock.yaml, yarn.lock ou bun.lock.")
    lockfile = lockfiles.get(manager, "bun.lock")
    if not (root / lockfile).is_file() and not (manager == "bun" and (root / "bun.lockb").is_file()):
        raise ProjectValidationError("packageManager não corresponde a um lockfile presente no projeto.")

    dependencies: dict[str, str] = {}
    for section in ("dependencies", "devDependencies"):
        values = package.get(section) or {}
        if isinstance(values, dict):
            dependencies.update(values)
    for dependency in ("@capacitor/core", "@capacitor/cli", "@capacitor/android"):
        if dependency not in dependencies:
            raise ProjectValidationError(f"Dependência obrigatória ausente: {dependency}.")

    app_id, app_name, web_dir, config_file = _read_config(root)
    if app_id != expected_app_id:
        raise ProjectValidationError("applicationId informado não corresponde ao appId do projeto.")
    if app_name != expected_app_name:
        raise ProjectValidationError("appName informado não corresponde ao appName do projeto.")
    return {
        "packageManager": manager,
        "lockfile": lockfile,
        "webDir": web_dir,
        "appId": app_id,
        "appName": app_name,
        "configFile": config_file,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True)
    parser.add_argument("--app-id", required=True)
    parser.add_argument("--app-name", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    try:
        result = validate_project(Path(args.root), args.app_id, args.app_name)
    except ProjectValidationError as exc:
        print(f"KS-C project validation blocked: {exc}")
        return 1
    Path(args.output).write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    print(f"KS-C project validated: {result['packageManager']} / {result['configFile']} / {result['webDir']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
