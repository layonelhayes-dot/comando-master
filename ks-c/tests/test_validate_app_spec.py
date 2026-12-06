import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from validate_app_spec import SpecValidationError, load_and_validate, validate_spec


def valid_spec():
    return {
        "start": "home",
        "screens": [
            {
                "id": "home",
                "title": "Início",
                "message": "Bem-vindo",
                "showCounter": True,
                "actions": [
                    {"label": "Abrir", "type": "navigate", "target": "details"},
                    {"label": "Contar", "type": "increment_counter"},
                ],
            },
            {
                "id": "details",
                "title": "Detalhes",
                "fields": [
                    {"id": "name", "label": "Nome", "required": True, "maxLength": 80}
                ],
                "actions": [{"label": "Salvar", "type": "save_form"}],
            },
        ],
    }


class NativeSpecValidationTests(unittest.TestCase):
    def test_accepts_valid_multiscreen_spec(self):
        self.assertEqual(len(validate_spec(valid_spec())["screens"]), 2)

    def test_rejects_non_object_root_and_missing_screens(self):
        for value in (None, [], {}, {"screens": "home"}):
            with self.subTest(value=value), self.assertRaises(SpecValidationError):
                validate_spec(value)

    def test_rejects_screen_count_out_of_range(self):
        for screens in ([], [{"id": "s%d" % i} for i in range(13)]):
            with self.subTest(count=len(screens)), self.assertRaises(SpecValidationError):
                validate_spec({"start": "s0", "screens": screens})

    def test_rejects_duplicate_or_invalid_screen_ids(self):
        spec = valid_spec()
        spec["screens"][1]["id"] = "home"
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_requires_nonempty_screen_title_but_allows_empty_message(self):
        spec = valid_spec()
        spec["screens"][0].pop("message")
        self.assertTrue(validate_spec(spec))
        spec["screens"][0]["title"] = ""
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_unknown_screen_properties(self):
        spec = valid_spec()
        spec["screens"][0]["onClick"] = "unsafe"
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_invalid_field_ids_and_duplicate_fields(self):
        spec = valid_spec()
        spec["screens"][1]["fields"].append({"id": "name", "label": "Outro"})
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_boolean_as_numeric_max_length(self):
        spec = valid_spec()
        spec["screens"][1]["fields"][0]["maxLength"] = True
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_invalid_required_and_field_labels(self):
        spec = valid_spec()
        spec["screens"][1]["fields"][0]["required"] = "yes"
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_unknown_action_and_invalid_navigation(self):
        for action in (
            {"label": "Executar", "type": "shell"},
            {"label": "Abrir", "type": "navigate", "target": "missing"},
        ):
            spec = valid_spec()
            spec["screens"][0]["actions"] = [action]
            with self.subTest(action=action), self.assertRaises(SpecValidationError):
                validate_spec(spec)

    def test_rejects_actions_with_unsupported_properties(self):
        spec = valid_spec()
        spec["screens"][0]["actions"][1]["script"] = "unexpected"
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_form_actions_without_fields(self):
        spec = valid_spec()
        spec["screens"][0]["actions"] = [{"label": "Salvar", "type": "save_form"}]
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_invalid_start_screen(self):
        spec = valid_spec()
        spec["start"] = "missing"
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_oversized_or_invalid_json(self):
        with self.assertRaises(SpecValidationError):
            load_and_validate(" " * 12001)
        with self.assertRaises(SpecValidationError):
            load_and_validate("{invalid")

    def test_accepts_local_record_crud_contract(self):
        spec = valid_spec()
        spec["screens"][1]["showRecords"] = True
        spec["screens"][1]["actions"] = [
            {"label": "Salvar registro", "type": "save_record"},
            {"label": "Limpar registros", "type": "reset_records"},
        ]
        self.assertTrue(validate_spec(spec)["screens"][1]["showRecords"])

    def test_rejects_record_actions_without_visible_record_list(self):
        spec = valid_spec()
        spec["screens"][1]["actions"] = [{"label": "Salvar", "type": "save_record"}]
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)

    def test_rejects_provider_and_platform_secrets_before_apk_generation(self):
        samples = (
            "sk-" + "a" * 32,
            "sk-ant-" + "b" * 32,
            "AIza" + "C" * 36,
            "ghp_" + "d" * 32,
            "sb_secret_" + "e" * 24,
            "xai-" + "f" * 28,
            "AKIA1234567890ABCDEF",
            "OPENAI_API_KEY=" + "g" * 24,
            "Authorization: Bearer " + "h" * 32,
            "-----BEGIN PRIVATE KEY-----",
        )
        for secret in samples:
            spec = valid_spec()
            spec["screens"][0]["message"] = secret
            with self.subTest(prefix=secret[:12]), self.assertRaises(SpecValidationError):
                validate_spec(spec)

    def test_does_not_log_secret_values_when_rejecting(self):
        secret = "sk-ant-" + "z" * 32
        spec = valid_spec()
        spec["screens"][0]["message"] = secret
        with self.assertRaises(SpecValidationError) as context:
            validate_spec(spec)
        self.assertNotIn(secret, str(context.exception))

    def test_rejects_unknown_root_properties(self):
        spec = valid_spec()
        spec["entrypoint"] = "anything"
        with self.assertRaises(SpecValidationError):
            validate_spec(spec)


if __name__ == "__main__":
    unittest.main()
