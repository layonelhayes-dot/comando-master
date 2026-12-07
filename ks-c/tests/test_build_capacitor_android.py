import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from build_capacitor_android import build_environment, package_command, run


class CapacitorBuildHardeningTests(unittest.TestCase):
    def test_dependency_install_disables_lifecycle_scripts_for_all_managers(self):
        expected = {
            "npm": "--ignore-scripts",
            "pnpm": "--ignore-scripts",
            "yarn": "--mode=skip-builds",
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
                self.assertNotIn("--mode=skip-builds", command)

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
            self.assertEqual(result["npm_config_ignore_scripts"], "true")
            self.assertEqual(result["YARN_ENABLE_SCRIPTS"], "false")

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


if __name__ == "__main__":
    unittest.main()
