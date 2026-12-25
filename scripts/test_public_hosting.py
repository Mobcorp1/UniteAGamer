import json
import tempfile
import unittest
from pathlib import Path
from build_public_hosting import BLOCKED, PUBLIC_DIRS, PUBLIC_FILES, RETIRED_WORKER, stage


class PublicHostingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        web = self.root / "web"
        web.mkdir()
        for d in PUBLIC_DIRS:
            (web / d).mkdir()
            (web / d / "index.html").write_text(d)
        for f in PUBLIC_FILES | BLOCKED:
            (web / f).write_text(f)
        routes = ["/app", "/app/", "/app.html", "/main.dart.*", "/flutter_bootstrap.js",
                  "/flutter.js", "/manifest.json", "/manifest-uag-v2.json"]
        (self.root / "firebase.json").write_text(json.dumps({
            "hosting": {"public":"build/web","predeploy":["dart run whatever"],
                        "rewrites":[{"source":"/api/beta/**","function":{"functionId":"uagBetaRegistration","region":"us-central1"}}],
                        "redirects":[{"source":r,"destination":"/arc-raiders/","type":302} for r in routes]},
            "firestore":{"rules":"firestore.rules"}, "functions":{"source":"functions"},
        }))

    def test_publish_only_approved_public_files(self):
        output, config = stage(self.root)
        self.assertEqual({p.name for p in output.iterdir()}, PUBLIC_FILES | PUBLIC_DIRS | {"flutter_service_worker.js"})
        self.assertEqual((output / "flutter_service_worker.js").read_text(), RETIRED_WORKER)
        self.assertFalse(any((output / p).exists() for p in BLOCKED - {"flutter_service_worker.js"}))
        actual = json.loads(config.read_text())
        self.assertEqual(set(actual), {"hosting"})
        self.assertNotIn("predeploy", actual["hosting"])
        self.assertEqual(actual["hosting"]["rewrites"][0]["function"]["functionId"], "uagBetaRegistration")
        self.assertIn("/app/**", [v["source"] for v in actual["hosting"]["redirects"]])

    def test_unknown_files_fail_closed(self):
        (self.root / "web" / "unreviewed-app-launch.html").write_text("unfinished app")
        with self.assertRaisesRegex(ValueError, "allowlist needs review"):
            stage(self.root)

    def test_repeated_stage_does_not_retain_old_files(self):
        output, _ = stage(self.root)
        (output / "old-app.js").write_text("old build")
        stage(self.root)
        self.assertFalse((output / "old-app.js").exists())

    def test_missing_beta_route_fails(self):
        cfg = self.root / "firebase.json"
        data = json.loads(cfg.read_text())
        data["hosting"]["rewrites"] = []
        cfg.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, "Beta registration"):
            stage(self.root)


if __name__ == "__main__":
    unittest.main()
