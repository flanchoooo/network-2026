"""Deployment failure-path checks; no SSH, database or real production writes."""
import hashlib
import importlib.util
import io
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import MagicMock, patch

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
import activate
from bootstrap_host import read_env, write_env

RELEASE = "a" * 40 + "-12-1"

class SafetyTests(unittest.TestCase):
    def test_html_cannot_deploy_without_its_real_module_asset(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "index.html").write_text('<script type="module" src="/assets/missing.js"></script>')
            with self.assertRaisesRegex(ValueError, "asset is missing"):
                activate.frontend_script(root)
    def test_tar_traversal_and_links_are_rejected(self):
        for name, kind in (("../outside.txt", "file"), ("/outside.txt", "file"), ("link", "symlink")):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                archive = root / "bad.tar.gz"
                with tarfile.open(archive, "w:gz") as target:
                    member = tarfile.TarInfo(name)
                    if kind == "symlink":
                        member.type, member.linkname = tarfile.SYMTYPE, "/etc/shadow"
                        target.addfile(member)
                    else:
                        member.size = 4
                        target.addfile(member, io.BytesIO(b"test"))
                with self.assertRaises(ValueError):
                    activate.safe_extract(archive, root / "extracted")
                self.assertFalse((root / "outside.txt").exists())

    def test_archive_size_limit_is_enforced_before_extract(self):
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "big.tar.gz"
            with tarfile.open(archive, "w:gz") as target:
                member = tarfile.TarInfo("index.html")
                member.size = 4
                target.addfile(member, io.BytesIO(b"test"))
            with self.assertRaisesRegex(ValueError, "size limit"):
                activate.safe_extract(archive, Path(directory) / "out", max_bytes=3)

    def test_systemd_literals_roundtrip_without_shell_expansion(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "network.env"
            values = {"DB_PASSWORD": "synthetic$()\\value\"with spaces",
                      "DOCUMENT_COMPANY_NAME": "Network Connection"}
            write_env(path, values)
            self.assertEqual(read_env(path), values)
            path.write_text("DB_PASSWORD=synthetic  unquoted  spaces\n")
            self.assertEqual(read_env(path)["DB_PASSWORD"], "synthetic  unquoted  spaces")
            path.write_text("DB_USERNAME=one\nDB_USERNAME=two\n")
            with self.assertRaisesRegex(ValueError, "Duplicate"):
                read_env(path)

class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.config = self.root / "etc"
        self.config.mkdir()
        (self.config / "deployment.ready").write_text("{}")
        write_env(self.config / "network.env", {
            "SPRING_FLYWAY_ENABLED": "false", "BOOTSTRAP_ADMIN_ENABLED": "false",
            "PUBLIC_BASE_URL": activate.ORIGIN, "SERVER_ADDRESS": "127.0.0.1",
        })
        self.incoming_base = self.root / "incoming"
        self.incoming_base.mkdir()
        self.incoming = self.incoming_base / ("backend-" + RELEASE)
        self.incoming.mkdir()
        (self.incoming / "app.jar").write_bytes(b"synthetic-new-jar")
        (self.incoming / "schema.sha256").write_text("unchanged schema")
        (self.config / "schema.sha256").write_text("unchanged schema")
        self.checksums()
        self.app = self.root / "app"
        self.web = self.root / "web"
        self.prior = self.app / "releases/prior"
        self.prior.mkdir(parents=True)
        (self.prior / "app.jar").write_bytes(b"existing-jar")
        for name, value in (("CONFIG", self.config), ("ROOT", self.app), ("WEB", self.web),
                            ("INCOMING", self.incoming_base)):
            patcher = patch.object(activate, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def checksums(self):
        (self.incoming / "SHA256SUMS").write_text("".join(
            hashlib.sha256((self.incoming / name).read_bytes()).hexdigest() + "  " + name + "\n"
            for name in ("app.jar", "schema.sha256")))

    def test_checksum_failure_cannot_activate_a_release(self):
        (self.incoming / "app.jar").write_bytes(b"tampered")
        with patch.object(activate, "switch") as switch, patch.object(activate, "run") as run:
            with self.assertRaisesRegex(ValueError, "checksum mismatch"):
                activate.deploy("backend", RELEASE, self.incoming)
            switch.assert_not_called()
            run.assert_not_called()

    def test_changed_migrations_cannot_start_application_or_touch_baseline(self):
        (self.incoming / "schema.sha256").write_text("new migration")
        self.checksums()
        with patch.object(activate, "switch") as switch, patch.object(activate, "run") as run:
            with self.assertRaisesRegex(RuntimeError, "migration review"):
                activate.deploy("backend", RELEASE, self.incoming)
            switch.assert_not_called()
            run.assert_not_called()
        self.assertEqual((self.config / "schema.sha256").read_text(), "unchanged schema")

    def test_enabled_bootstrap_blocks_routine_deployment(self):
        env = read_env(self.config / "network.env")
        env["BOOTSTRAP_ADMIN_ENABLED"] = "true"
        write_env(self.config / "network.env", env)
        with patch.object(activate, "run") as run:
            with self.assertRaisesRegex(ValueError, "BOOTSTRAP_ADMIN_ENABLED"):
                activate.deploy("backend", RELEASE, self.incoming)
            run.assert_not_called()

    def test_failed_readiness_restores_old_binary_without_restoring_database(self):
        with patch.object(activate, "previous_release", return_value=self.prior), \
             patch.object(activate, "switch") as switch, \
             patch.object(activate, "run") as run, \
             patch.object(activate, "health", side_effect=[RuntimeError("synthetic health failure"), None]):
            with self.assertRaisesRegex(RuntimeError, "synthetic health failure"):
                activate.deploy("backend", RELEASE, self.incoming)
            self.assertEqual(switch.call_args_list[-1].args[1], self.prior)
            self.assertEqual(run.call_count, 2)
        self.assertEqual((self.prior / "app.jar").read_bytes(), b"existing-jar")
        self.assertEqual((self.config / "schema.sha256").read_text(), "unchanged schema")

    def test_healthy_release_checks_public_https(self):
        with patch.object(activate, "previous_release", return_value=self.prior), \
             patch.object(activate, "switch") as switch, patch.object(activate, "run"), \
             patch.object(activate, "health") as health:
            activate.deploy("backend", RELEASE, self.incoming)
            self.assertEqual(switch.call_count, 1)
            self.assertEqual(health.call_args.args[0], activate.ORIGIN + "/actuator/health")
        self.assertEqual((self.app / "releases" / RELEASE / "app.jar").read_bytes(), b"synthetic-new-jar")

    def test_frontend_http_failure_restores_previous_html_without_restarting_api(self):
        incoming = self.incoming_base / ("frontend-" + RELEASE)
        incoming.mkdir()
        archive = incoming / "frontend.tar.gz"
        with tarfile.open(archive, "w:gz") as target:
            for name, body in (("index.html", b'<title>Network Connection</title><script type="module" src="/assets/app.js"></script>'),
                               ("assets/app.js", b"//synthetic-client")):
                member = tarfile.TarInfo(name)
                member.size = len(body)
                target.addfile(member, io.BytesIO(body))
        (incoming / "SHA256SUMS").write_text(hashlib.sha256(archive.read_bytes()).hexdigest() + "  frontend.tar.gz\n")
        prior = self.web / "releases/prior"
        prior.mkdir(parents=True)
        (prior / "index.html").write_text("previous frontend")
        response = MagicMock()
        response.__enter__.return_value.status = 503
        with patch.object(activate, "previous_release", return_value=prior), \
             patch.object(activate, "switch") as switch, patch.object(activate, "run") as run, \
             patch.object(activate, "health"), patch.object(activate.urllib.request, "urlopen", return_value=response):
            with self.assertRaisesRegex(RuntimeError, "Frontend HTTP verification"):
                activate.deploy("frontend", RELEASE, incoming)
            self.assertEqual(switch.call_args_list[-1].args[1], prior)
            run.assert_not_called()
        self.assertEqual((prior / "index.html").read_text(), "previous frontend")

if __name__ == "__main__":
    unittest.main()
