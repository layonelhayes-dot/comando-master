import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from validate_capacitor_project import ProjectValidationError, validate_project


class CapacitorProjectValidationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "package.json").write_text(json.dumps({
            "name": "fixture",
            "scripts": {"build": "vite build"},
            "dependencies": {
                "@capacitor/core": "^7.0.0",
                "@capacitor/cli": "^7.0.0",
                "@capacitor/android": "^7.0.0",
            },
        }), encoding="utf-8")
        (self.root / "package-lock.json").write_text('{"lockfileVersion":3,"packages":{}}', encoding="utf-8")
        (self.root / "capacitor.config.ts").write_text(
            'const config = { appId: "com.example.app", appName: "Example App", webDir: "dist" };',
            encoding="utf-8",
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_accepts_a_locked_capacitor_project(self):
        result = validate_project(self.root, "com.example.app", "Example App")
        self.assertEqual(result["packageManager"], "npm")
        self.assertEqual(result["webDir"], "dist")

    def test_rejects_missing_lockfile_and_build_script(self):
        (self.root / "package-lock.json").unlink()
        with self.assertRaises(ProjectValidationError):
            validate_project(self.root, "com.example.app", "Example App")
        (self.root / "package-lock.json").write_text("{}", encoding="utf-8")
        package = json.loads((self.root / "package.json").read_text())
        package["scripts"] = {}
        (self.root / "package.json").write_text(json.dumps(package), encoding="utf-8")
        with self.assertRaises(ProjectValidationError):
            validate_project(self.root, "com.example.app", "Example App")

    def test_rejects_missing_capacitor_dependencies(self):
        package = json.loads((self.root / "package.json").read_text())
        del package["dependencies"]["@capacitor/android"]
        (self.root / "package.json").write_text(json.dumps(package), encoding="utf-8")
        with self.assertRaises(ProjectValidationError):
            validate_project(self.root, "com.example.app", "Example App")

    def test_rejects_mismatched_app_identity_and_remote_server_url(self):
        with self.assertRaises(ProjectValidationError):
            validate_project(self.root, "com.other.app", "Example App")
        (self.root / "capacitor.config.ts").write_text(
            'const config = { appId: "com.example.app", appName: "Example App", webDir: "dist", server: { url: "https://example.com" } };',
            encoding="utf-8",
        )
        with self.assertRaises(ProjectValidationError):
            validate_project(self.root, "com.example.app", "Example App")

    def test_rejects_web_directory_traversal(self):
        (self.root / "capacitor.config.ts").write_text(
            'const config = { appId: "com.example.app", appName: "Example App", webDir: "../dist" };',
            encoding="utf-8",
        )
        with self.assertRaises(ProjectValidationError):
            validate_project(self.root, "com.example.app", "Example App")


if __name__ == "__main__":
    unittest.main()
