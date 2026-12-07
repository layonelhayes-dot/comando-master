import json
import os
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from build_capacitor_android import build_environment, main, package_command, run


class CapacitorBuildHardeningTests(unittest.TestCase):
    def test_dependency_install_disables_lifecycle_scripts_for_all_managers(self):
        expected = {
            "npm": "--ignore-scripts",
            "pnpm": "--ignore-scripts",
            "yarn": "--mode=skip-build",
            "bun": "--ignore-scripts",
        }
        for manager, flag in expected.items():
            with self.subTest(manager=manager):
                command = package_command(manager, "install")
                self.assertIn(flag, command)

    def test_explicit_application_build_remains_enabled(self):
        for manager in ("npm", "pnpm", "yarn", "bun"):
            with self.subTest(manager=manager):
                command = package_command(manager, "build")
                self.assertIn("build", command)
                self.assertNotIn("--ignore-scripts", command)
                self.assertNotIn("--mode=skip-build", command)

    def test_build_environment_does_not_forward_runner_credentials(self):
        with tempfile.TemporaryDirectory() as temporary:
            home = Path(temporary) / "isolated"
            source = {
                "PATH": "/usr/bin:/bin",
                "HOME": "/home/runner",
                "GITHUB_TOKEN": "github-token-value",
                "ACTIONS_RUNTIME_TOKEN": "artifact-token-value",
                "ACTIONS_ID_TOKEN_REQUEST_TOKEN": "oidc-token-value",
                "AWS_ACCESS_KEY_ID": "aws-access-key",
                "NPM_TOKEN": "npm-token-value",
                "DEPLOY_API_KEY": "deploy-key-value",
                "JAVA_HOME": "/opt/java",
                "ANDROID_HOME": "/opt/android",
                "ANDROID_SDK_ROOT": "/opt/android",
                "GH_TOKEN": "gh-token-value",
                "GITHUB_OUTPUT": "/tmp/github-output",
            }
            result = build_environment(source, home)

            for key in (
                "GITHUB_TOKEN",
                "ACTIONS_RUNTIME_TOKEN",
                "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
                "AWS_ACCESS_KEY_ID",
                "NPM_TOKEN",
                "DEPLOY_API_KEY",
                "GH_TOKEN",
                "GITHUB_OUTPUT",
            ):
                self.assertNotIn(key, result)
            self.assertEqual(result["PATH"], source["PATH"])
            self.assertEqual(result["JAVA_HOME"], source["JAVA_HOME"])
            self.assertEqual(result["ANDROID_HOME"], source["ANDROID_HOME"])
            self.assertEqual(Path(result["HOME"]), home)
            self.assertEqual(Path(result["GRADLE_USER_HOME"]), home / "gradle")

    def test_generic_build_workflow_uses_unprivileged_credential_limited_job(self):
        repository_root = Path(__file__).resolve().parents[2]
        workflow = (repository_root / ".github" / "workflows" / "ks-c-project-build.yml").read_text(encoding="utf-8")
        build_job = workflow.split("  build-android:", 1)[1]
        self.assertIn("permissions:", build_job)
        self.assertIn("contents: read", build_job)
        self.assertIn("sudo useradd --system --user-group", build_job)
        self.assertIn("env -i", build_job)
        self.assertIn("Build Capacitor Android project as an unprivileged user", build_job)
        self.assertNotIn("secrets.", build_job)
        self.assertNotIn("GITHUB_TOKEN", build_job)
        self.assertNotIn("ACTIONS_RUNTIME_TOKEN", build_job)

    def test_timed_out_process_is_terminated(self):
        with tempfile.TemporaryDirectory() as temporary:
            started = time.monotonic()
            with self.assertRaisesRegex(RuntimeError, "excedeu o limite"):
                run(
                    [sys.executable, "-c", "import time; time.sleep(5)"],
                    Path(temporary),
                    {"PATH": os.environ.get("PATH", "/usr/bin:/bin")},
                    timeout_seconds=1,
                )
            self.assertLess(time.monotonic() - started, 4)

    def test_end_to_end_fixture_build_uses_clean_environment_and_writes_provenance(self):
        with tempfile.TemporaryDirectory() as temporary:
            temp = Path(temporary)
            root = temp / "project"
            bin_dir = temp / "bin"
            android_home = temp / "android-sdk"
            output_dir = temp / "output"
            for directory in (root, bin_dir, android_home / "build-tools" / "35.0.0"):
                directory.mkdir(parents=True, exist_ok=True)

            (root / "package.json").write_text(
                json.dumps({
                    "name": "fixture",
                    "scripts": {"build": "vite build"},
                    "dependencies": {
                        "@capacitor/core": "^7.0.0",
                        "@capacitor/cli": "^7.0.0",
                        "@capacitor/android": "^7.0.0",
                    },
                }),
                encoding="utf-8",
            )
            (root / "package-lock.json").write_text(
                json.dumps({"lockfileVersion": 3, "packages": {}}),
                encoding="utf-8",
            )
            (root / "capacitor.config.ts").write_text(
                'const config = { appId: "com.example.app", appName: "Example App", webDir: "dist" };',
                encoding="utf-8",
            )

            def write_executable(name: str, source: str) -> None:
                executable = bin_dir / name
                executable.write_text("#!/usr/bin/env python3\n" + source, encoding="utf-8")
                executable.chmod(0o755)

            write_executable(
                "npm",
                "import json, os, pathlib, sys\n"
                "pathlib.Path('observed-build-env.json').write_text(json.dumps(dict(os.environ)), encoding='utf-8')\n"
                "if len(sys.argv) > 2 and sys.argv[1:3] == ['run', 'build']:\n"
                " pathlib.Path('dist').mkdir(exist_ok=True)\n"
                " pathlib.Path('dist/index.html').write_text('fixture build', encoding='utf-8')\n",
            )
            write_executable(
                "npx",
                "import pathlib, sys\n"
                "if len(sys.argv) > 3 and sys.argv[1:4] == ['--no-install', 'cap', 'add']:\n"
                " pathlib.Path('android').mkdir(exist_ok=True)\n",
            )
            write_executable(
                "gradle",
                "import pathlib, zipfile\n"
                "apk = pathlib.Path('app/build/outputs/apk/debug/app-debug.apk')\n"
                "apk.parent.mkdir(parents=True, exist_ok=True)\n"
                "with zipfile.ZipFile(apk, 'w') as archive:\n"
                " archive.writestr('AndroidManifest.xml', b'fixture')\n",
            )
            write_executable(
                "aapt",
                "print(\"package: name='com.example.app'\\n\")\n",
            )

            sdk_aapt = android_home / "build-tools" / "35.0.0" / "aapt"
            sdk_aapt.write_text((bin_dir / "aapt").read_text(encoding="utf-8"), encoding="utf-8")
            sdk_aapt.chmod(0o755)

            argv = [
                "build_capacitor_android.py",
                "--root", str(root),
                "--repository", "owner/repository",
                "--commit-sha", "a" * 40,
                "--app-id", "com.example.app",
                "--app-name", "Example App",
                "--output-dir", str(output_dir),
                "--install-timeout", "30",
                "--build-timeout", "30",
                "--gradle-timeout", "30",
            ]
            environment = {
                "PATH": f"{bin_dir}:/usr/bin:/bin",
                "ANDROID_HOME": str(android_home),
                "ANDROID_SDK_ROOT": str(android_home),
                "JAVA_HOME": "/opt/java-fixture",
                "GITHUB_TOKEN": "must-not-be-forwarded",
                "ACTIONS_RUNTIME_TOKEN": "must-not-be-forwarded",
                "NPM_TOKEN": "must-not-be-forwarded",
            }
            with patch.object(sys, "argv", argv), patch.dict(os.environ, environment, clear=True):
                self.assertEqual(main(), 0)

            observed = json.loads((root / "observed-build-env.json").read_text(encoding="utf-8"))
            self.assertNotIn("GITHUB_TOKEN", observed)
            self.assertNotIn("ACTIONS_RUNTIME_TOKEN", observed)
            self.assertNotIn("NPM_TOKEN", observed)
            self.assertNotEqual(observed["HOME"], environment.get("HOME"))
            self.assertNotIn("YARN_ENABLE_SCRIPTS", observed)

            apk = output_dir / "app-debug.apk"
            self.assertTrue(zipfile.is_zipfile(apk))
            provenance = json.loads((output_dir / "ks-c-build-provenance.json").read_text(encoding="utf-8"))
            self.assertEqual(provenance["commitSha"], "a" * 40)
            self.assertEqual(provenance["installScripts"], "disabled")
            self.assertEqual(len(provenance["sha256"]), 64)


if __name__ == "__main__":
    unittest.main()
