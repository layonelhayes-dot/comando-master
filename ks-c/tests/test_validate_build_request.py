import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from validate_build_request import validate_request


class BuildRequestValidationTests(unittest.TestCase):
    def test_accepts_and_normalizes_a_full_commit_sha(self):
        result = validate_request("owner/repository", "A" * 40, ".", "Example App", "com.example.app")
        self.assertEqual(result["source_commit_sha"], "a" * 40)
        self.assertEqual(result["source_path"], ".")

    def test_rejects_mutable_refs_and_invalid_repositories(self):
        for repository, sha in (("owner/repository", "main"), ("../private", "a" * 40), ("owner/../repo", "a" * 40)):
            with self.subTest(repository=repository, sha=sha), self.assertRaises(ValueError):
                validate_request(repository, sha, ".", "Example App", "com.example.app")

    def test_rejects_path_traversal_and_invalid_application_identity(self):
        for path in ("../private", "apps/../../private", "/root/project", r"apps\mobile"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                validate_request("owner/repository", "a" * 40, path, "Example App", "com.example.app")
        with self.assertRaises(ValueError):
            validate_request("owner/repository", "a" * 40, ".", "Example App", "com")
    def test_rejects_newlines_that_could_inject_workflow_outputs(self):
        with self.assertRaises(ValueError):
            validate_request("owner/repository", "a" * 40, ".", "App\\nsource_repository=attacker/repo", "com.example.app")
        with self.assertRaises(ValueError):
            validate_request("owner/repository", "a" * 40, "apps\\nmalicious", "Example App", "com.example.app")

    def test_rejects_empty_and_oversized_names(self):
        for name in ("", "x" * 51):
            with self.subTest(name=name), self.assertRaises(ValueError):
                validate_request("owner/repository", "a" * 40, ".", name, "com.example.app")


if __name__ == "__main__":
    unittest.main()
