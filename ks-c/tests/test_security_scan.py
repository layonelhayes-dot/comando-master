import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from security_scan import scan_project


class SecurityScanTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def write(self, name: str, content: str):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")

    def test_clean_project_with_safe_env_example_passes(self):
        self.write(".gitignore", ".env*\n!.env.example\nnode_modules/\n")
        self.write(".env.example", "SUPABASE_URL=https://example.supabase.co\n")
        self.write("src/main.ts", "export const app = true;\n")
        self.assertEqual(scan_project(self.root), [])

    def test_blocks_tracked_env_files_and_private_keys(self):
        self.write(".gitignore", ".env*\n!.env.example\n")
        self.write(".env.production", "SUPABASE_URL=https://example.supabase.co\n")
        self.write("secrets/id_rsa", "private material")
        findings = scan_project(self.root)
        self.assertIn(("SEC010", ".env.production"), findings)
        self.assertIn(("SEC010", "secrets/id_rsa"), findings)

    def test_blocks_provider_secrets_without_echoing_values(self):
        secret = "sk-ant-" + "x" * 40
        self.write(".gitignore", ".env*\n!.env.example\n")
        self.write("src/config.ts", 'const key = "' + secret + '";\n')
        findings = scan_project(self.root)
        self.assertIn(("SEC002", "src/config.ts"), findings)
        self.assertNotIn(secret, repr(findings))

    def test_requires_env_ignore_and_example_exception(self):
        self.write(".gitignore", "node_modules/\n")
        self.assertIn(("SEC011", ".gitignore"), scan_project(self.root))
        self.write(".gitignore", ".env*\n")
        self.assertIn(("SEC012", ".gitignore"), scan_project(self.root))

    def test_blocks_private_package_registry_credentials(self):
        self.write(".gitignore", ".env*\\n!.env.example\\n")
        self.write(".npmrc", "//registry.npmjs.org/:_authToken=" + "n" * 32)
        self.assertIn(("SEC016", ".npmrc"), scan_project(self.root))

    def test_rejects_symlinks_without_following_them(self):
        self.write(".gitignore", ".env*\n!.env.example\n")
        target = self.root / "outside.txt"
        target.write_text("safe", encoding="utf-8")
        link = self.root / "src" / "linked.txt"
        link.parent.mkdir()
        try:
            link.symlink_to(target)
        except OSError:
            self.skipTest("Symlinks are unavailable on this runner.")
        self.assertIn(("SEC014", "src/linked.txt"), scan_project(self.root))


if __name__ == "__main__":
    unittest.main()
