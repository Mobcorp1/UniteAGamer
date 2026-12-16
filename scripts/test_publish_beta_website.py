import unittest
from pathlib import Path

from publish_beta_website import config_with_beta, bundle, candidate_files, selected_index, FILES, GTA_GUIDE_PATHS, rules_candidate, without_trading_watch, BETA_RULES, BETA_ANCHOR, WATCH_RULE

class OverlayTests(unittest.TestCase):
    def test_preserves_every_existing_setting_and_route(self):
        original = {"rewrites":[{"glob":"**","path":"/app.html"}],
                    "headers":[{"glob":"/","headers":{"Cache-Control":"no-cache"}}],
                    "cleanUrls":True}
        result = config_with_beta(original,"uagbetaregistration")
        self.assertEqual(result["rewrites"][1:],original["rewrites"])
        self.assertEqual(result["headers"][:-1],original["headers"])
        self.assertEqual(result["cleanUrls"],True)
        self.assertEqual(len(original["rewrites"]),1)
        self.assertEqual(config_with_beta(result,"uagbetaregistration"),result)

    def test_rejects_conflicting_beta_route_or_header(self):
        for config in [{"rewrites":[{"glob":"/api/beta/**","path":"/something-else"}]},
                       {"headers":[{"glob":"/beta-preferences.html","headers":{"Cache-Control":"public"}}]}]:
            with self.assertRaises(RuntimeError):
                config_with_beta(config,"uagbetaregistration")

    def test_beta_only_overlay_preserves_unpublished_gta_resources(self):
        old, new, beta, full = b'old', b'new', b'beta', b'full'
        self.assertEqual(selected_index({}, old, old, new, beta, full), beta)
        self.assertEqual(selected_index({}, beta, old, new, beta, full), beta)
        existing = dict.fromkeys(GTA_GUIDE_PATHS, 'hash')
        self.assertEqual(selected_index(existing, old, old, new, beta, full), full)
        self.assertEqual(selected_index(existing, new, old, new, beta, full), full)
        self.assertEqual(selected_index(existing, beta, old, new, beta, full), full)
        with self.assertRaises(RuntimeError):
            selected_index({}, new, old, new, beta, full)
        with self.assertRaises(RuntimeError):
            selected_index(existing, b'unreviewed', old, new, beta, full)

    def test_bundle_uses_selected_homepage(self):
        import gzip
        contents=candidate_files(b'approved-beta-homepage')
        manifest, blobs = bundle(contents)
        self.assertEqual(gzip.decompress(blobs[manifest['/index.html']]),b'approved-beta-homepage')
        self.assertEqual(set(manifest),{"/"+name for name in FILES})

    def test_rules_candidate_preserves_both_live_variants(self):
        approved = Path("firestore.rules").read_bytes().replace(b"\r\n", b"\n").strip()
        original = approved.replace(BETA_RULES, b"", 1)
        self.assertIn(WATCH_RULE, original)
        self.assertEqual(rules_candidate(original, original, approved),approved)
        self.assertEqual(rules_candidate(approved, original, approved),approved)
        original_without_watch = without_trading_watch(original)
        approved_without_watch = without_trading_watch(approved)
        self.assertEqual(rules_candidate(original_without_watch, original, approved),approved_without_watch)
        self.assertEqual(rules_candidate(approved_without_watch, original, approved),approved_without_watch)
        self.assertEqual(approved_without_watch.replace(BETA_RULES,b"",1),original_without_watch)
        self.assertNotIn(WATCH_RULE,approved_without_watch)
        for unexpected in (original+b"// drift",approved_without_watch.replace(b"allow read, write: if false",b"allow read, write: if true",1)):
            with self.assertRaises(RuntimeError):
                rules_candidate(unexpected,original,approved)
        with self.assertRaises(RuntimeError):
            rules_candidate(original,original,approved.replace(BETA_ANCHOR,b"    match /unreviewed/{id} {",1))

    def test_bundles_only_five_approved_public_files(self):
        manifest,blobs=bundle()
        self.assertEqual(set(manifest),{"/"+name for name in FILES})
        self.assertEqual(set(manifest.values()),set(blobs))
        self.assertEqual(len(manifest),5)

if __name__=="__main__":
    unittest.main()
