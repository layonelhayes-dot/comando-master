#!/usr/bin/env python3
"""Validate and materialize a KS-C declarative native-app specification."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

MAX_SPEC_BYTES = 12_000
# The declarative spec is embedded in the APK. Reject recognizable secrets before
# writing the JSON asset; never include the matched value in an exception/log.
SECRET_PATTERNS = (
    re.compile(r"\\bsk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{24,}\\b"),
    re.compile(r"\\bsk-ant-[A-Za-z0-9_-]{24,}\\b"),
    re.compile(r"\\bAIza[0-9A-Za-z_-]{30,}\\b"),
    re.compile(r"\\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\\b"),
    re.compile(r"\\b(?:xai-[A-Za-z0-9_-]{20,}|sb_secret_[A-Za-z0-9_-]{16,}|sbp_[A-Za-z0-9_-]{16,})\\b"),
    re.compile(r"\\bAKIA[0-9A-Z]{16}\\b"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"(?:OPENAI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|DEEPSEEK_API_KEY|XAI_API_KEY|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ACCESS_TOKEN)\\s*[:=]\\s*[\\\"']?[A-Za-z0-9._-]{20,}", re.IGNORECASE),
    re.compile(r"authorization\\s*[:=]\\s*[\\\"']?Bearer\\s+[A-Za-z0-9._~+/-]{20,}", re.IGNORECASE),
)
SCREEN_ID = re.compile(r"[a-z][a-z0-9_-]{0,31}")
FIELD_ID = SCREEN_ID
ALLOWED_ACTIONS = {"navigate", "save_form", "reset_form", "save_record", "reset_records", "increment_counter", "reset_counter"}
SPEC_KEYS = {"start", "screens"}
SCREEN_KEYS = {"id", "title", "message", "showCounter", "showRecords", "fields", "actions"}
FIELD_KEYS = {"id", "label", "placeholder", "required", "maxLength"}
ACTION_KEYS = {"label", "type", "target"}


class SpecValidationError(ValueError):
    """Raised when a generated app spec is unsafe or unsupported."""


def _only_keys(value: dict[str, Any], allowed: set[str], where: str) -> None:
    extra = set(value) - allowed
    if extra:
        raise SpecValidationError(f"Campos não suportados em {where}: {', '.join(sorted(extra))}.")


def validate_spec(spec: Any) -> dict[str, Any]:
    if not isinstance(spec, dict):
        raise SpecValidationError("A especificação precisa ser um objeto JSON.")
    _only_keys(spec, SPEC_KEYS, "raiz")
    serialized = json.dumps(spec, ensure_ascii=False, separators=(",", ":"))
    if any(pattern.search(serialized) for pattern in SECRET_PATTERNS):
        raise SpecValidationError("A especificação contém material com aparência de credencial ou chave privada; nenhum APK foi gerado.")
    screens = spec.get("screens")
    if not isinstance(screens, list) or not 1 <= len(screens) <= 12:
        raise SpecValidationError("A especificação deve conter de 1 a 12 telas.")

    ids: set[str] = set()
    for screen in screens:
        if not isinstance(screen, dict):
            raise SpecValidationError("Cada tela deve ser um objeto JSON.")
        _only_keys(screen, SCREEN_KEYS, "tela")
        sid = screen.get("id")
        if not isinstance(sid, str) or not SCREEN_ID.fullmatch(sid) or sid in ids:
            raise SpecValidationError("IDs de tela inválidos ou duplicados.")
        ids.add(sid)
        title = screen.get("title")
        if not isinstance(title, str) or not 1 <= len(title) <= 60:
            raise SpecValidationError(f"Título inválido na tela {sid}.")
        message = screen.get("message", "")
        if not isinstance(message, str) or len(message) > 240:
            raise SpecValidationError(f"Mensagem inválida na tela {sid}.")
        if not isinstance(screen.get("showCounter", False), bool):
            raise SpecValidationError(f"showCounter inválido na tela {sid}.")
        if not isinstance(screen.get("showRecords", False), bool):
            raise SpecValidationError(f"showRecords inválido na tela {sid}.")

        fields = screen.get("fields", [])
        if not isinstance(fields, list) or len(fields) > 12:
            raise SpecValidationError(f"A tela {sid} pode ter no máximo 12 campos.")
        field_ids: set[str] = set()
        for item in fields:
            if not isinstance(item, dict):
                raise SpecValidationError(f"Campo inválido na tela {sid}.")
            _only_keys(item, FIELD_KEYS, f"campo da tela {sid}")
            fid = item.get("id")
            if not isinstance(fid, str) or not FIELD_ID.fullmatch(fid) or fid in field_ids:
                raise SpecValidationError(f"ID de campo inválido ou duplicado na tela {sid}.")
            field_ids.add(fid)
            label = item.get("label")
            if not isinstance(label, str) or not 1 <= len(label) <= 40:
                raise SpecValidationError(f"Rótulo inválido no campo {fid}.")
            placeholder = item.get("placeholder", "")
            if not isinstance(placeholder, str) or len(placeholder) > 60:
                raise SpecValidationError(f"Placeholder inválido no campo {fid}.")
            if not isinstance(item.get("required", False), bool):
                raise SpecValidationError(f"required inválido no campo {fid}.")
            max_length = item.get("maxLength", 120)
            if isinstance(max_length, bool) or not isinstance(max_length, int) or not 1 <= max_length <= 200:
                raise SpecValidationError(f"maxLength inválido no campo {fid}.")

        actions = screen.get("actions", [])
        if not isinstance(actions, list) or len(actions) > 8:
            raise SpecValidationError(f"A tela {sid} pode ter no máximo 8 ações.")
        for action in actions:
            if not isinstance(action, dict):
                raise SpecValidationError("Cada ação deve ser um objeto JSON.")
            _only_keys(action, ACTION_KEYS, f"ação da tela {sid}")
            label, kind = action.get("label"), action.get("type")
            if not isinstance(label, str) or not 1 <= len(label) <= 32:
                raise SpecValidationError("Cada ação precisa de um label de 1 a 32 caracteres.")
            if not isinstance(kind, str) or kind not in ALLOWED_ACTIONS:
                raise SpecValidationError(f"Tipo de ação não permitido: {kind}")
            if kind == "navigate":
                if not isinstance(action.get("target"), str):
                    raise SpecValidationError("Ação de navegação precisa de um destino.")
            elif "target" in action:
                raise SpecValidationError(f"Ação {kind} não aceita destino.")
            if kind in {"save_form", "reset_form", "save_record"} and not fields:
                raise SpecValidationError(f"Ação {kind} exige campos na tela.")
            if kind in {"save_record", "reset_records"} and not screen.get("showRecords", False):
                raise SpecValidationError(f"Ação {kind} exige showRecords=true na tela.")

    start = spec.get("start")
    if not isinstance(start, str) or start not in ids:
        raise SpecValidationError("A tela inicial precisa corresponder a um ID existente.")
    for screen in screens:
        for action in screen.get("actions", []):
            if action["type"] == "navigate" and action.get("target") not in ids:
                raise SpecValidationError("Ação de navegação aponta para tela inexistente.")
    return spec


def load_and_validate(raw: str) -> dict[str, Any]:
    if len(raw.encode("utf-8")) > MAX_SPEC_BYTES:
        raise SpecValidationError("A especificação ultrapassa 12 KB.")
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise SpecValidationError(f"JSON inválido: {exc.msg}") from exc
    return validate_spec(parsed)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="JSON recebido do workflow")
    parser.add_argument("--output", required=True, help="Asset JSON validado")
    args = parser.parse_args()
    raw = Path(args.input).read_text(encoding="utf-8")
    spec = load_and_validate(raw)
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(spec, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Especificação KS-C validada: {len(spec['screens'])} tela(s).")


if __name__ == "__main__":
    main()
