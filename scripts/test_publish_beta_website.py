import copy
import json
import unittest
from unittest.mock import patch, Mock
import publish_beta_website as beta
import publish_website_pass4 as public_site
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit

from publish_beta_website import config_with_beta, bundle, candidate_files, selected_index, FILES, GTA_GUIDE_PATHS, rules_candidate, without_trading_watch, BETA_RULES, BETA_ANCHOR, WATCH_RULE, status_index, STATUS_FILES, AssetReferences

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

    def test_status_only_homepage_never_exposes_signup(self):
        original = Path("web/index.html").read_bytes()
        page = status_index(original)
        self.assertEqual(page.count(b"IN DEVELOPMENT"), 3)
        self.assertIn(b"Beta registrations opening soon.", page)
        section = page.split(b'id="beta-signup"', 1)[1].split(b'</section>', 1)[0]
        self.assertNotIn(b'href=', section)
        self.assertIn(b'Registration is temporarily unavailable', section)
        self.assertIn(b'Beta registration', page)
        self.assertNotIn(b'Beta news', page)
        legacy = status_index(original, legacy=True)
        self.assertIn(b'Follow development</a>', legacy)
        self.assertIn(b'Beta news', legacy)
        for name in (b"Unite A Gamer", b"UAG ARC Raiders Hub", b"UAG GTA Hub",
                     b'/guides/', b"/tools/"):
            self.assertIn(name, page)
        for forbidden in (b"/app.html", b"<form", b"/api/beta/", b"/public-assets/beta.js", b"data-beta-app=", b"Join the beta"):
            self.assertNotIn(forbidden, page)
        assets = AssetReferences()
        assets.feed(page.decode())
        self.assertIn("/public-assets/beta.css", assets.paths)
        self.assertNotIn("/public-assets/beta.js", assets.paths)
        with self.assertRaises(RuntimeError):
            status_index(b"<html>unknown</html>")

    def test_public_pages_link_to_beta_not_unfinished_web_builds(self):
        class Links(HTMLParser):
            def __init__(self):
                super().__init__()
                self.targets = []
            def handle_starttag(self, tag, attrs):
                if tag == "a":
                    href = dict(attrs).get("href")
                    if href:
                        self.targets.append(href)
        root = Path("web")
        directories = ("about", "guides", "tools", "maps", "community", "arc-raiders",
                       "gta-hub", "development", "gaming", "education", "publishing",
                       "careers", "clothing", "mobcorp", "partnerships", "involved")
        pages = [root / name for name in ("index.html", "privacy.html", "terms.html",
                 "support.html", "subscriptions-refunds.html", "beta-preferences.html", "404.html")]
        for directory in directories:
            pages.extend((root / directory).rglob("*.html"))
        for page in pages:
            with self.subTest(page=str(page)):
                self.assertTrue(page.is_file())
                parser = Links()
                parser.feed(page.read_text(encoding="utf-8"))
                for href in parser.targets:
                    self.assertFalse(urlsplit(href).path.lower().endswith("/app.html"), href)
        home = (root / "index.html").read_text(encoding="utf-8")
        for key in ("uag", "arc", "gta"):
            self.assertIn(f'data-beta-app="{key}"', home)
            self.assertIn(f'/involved/?project={key}&amp;type=news#choose', home)
        self.assertIn('name="playTesterConsent"', home)

    def test_public_web_build_closure_keeps_beta_and_other_routes(self):
        local = json.loads(Path("firebase.json").read_text(encoding="utf-8"))["hosting"]
        beta_rule = {"glob": "/api/beta/**", "run": {"serviceId": "uagbetaregistration", "region": "us-central1"}}
        legal_rule = {"glob": "/privacy", "path": "/privacy.html"}
        retained_redirect = {"glob": "/old-guide", "location": "/guides/", "statusCode": 301}
        live = {"cleanUrls": True, "rewrites": [beta_rule, legal_rule,
                {"glob": "**", "path": "/app.html"}],
                "redirects": [retained_redirect], "headers": [{"glob": "/", "headers": {"Cache-Control": "no-cache"}}]}
        original = copy.deepcopy(live)
        closed = public_site.close_public_app(live, local)
        self.assertEqual(live, original)
        self.assertEqual(closed["rewrites"], [beta_rule, legal_rule])
        self.assertEqual(closed["headers"], live["headers"])
        self.assertTrue(closed["cleanUrls"])
        self.assertEqual(closed["redirects"][-1], retained_redirect)
        self.assertEqual({r["glob"] for r in closed["redirects"][:-1]}, set(public_site.CLOSED_APP_SOURCES))
        self.assertTrue(all(r["statusCode"] == 302 and r["location"] == "/arc-raiders/" for r in closed["redirects"][:-1]))
        self.assertEqual(public_site.close_public_app(closed, local), closed)
        conflict = copy.deepcopy(live)
        conflict["redirects"].append({"glob": "/app.html", "location": "/unexpected", "statusCode": 301})
        with self.assertRaisesRegex(RuntimeError, "Conflicting app closure redirect"):
            public_site.close_public_app(conflict, local)
        with self.assertRaisesRegex(RuntimeError, "not present"):
            public_site.close_public_app(live, {"redirects": [], "rewrites": []})

    def test_public_overlay_includes_safe_entry_script(self):
        overlay = public_site.collect()
        self.assertIn("/public-assets/entry.js", overlay)
        self.assertNotIn(b"window.location.replace", overlay["/public-assets/entry.js"])
        self.assertNotIn("/app.html", overlay)
        self.assertNotIn("/main.dart.js", overlay)

    def test_status_overlay_is_scoped_and_can_transition_to_full_beta(self):
        contents = {"index.html": status_index(Path("web/index.html").read_bytes()),
                    "public-assets/beta.css": Path("web/public-assets/beta.css").read_bytes()}
        manifest, blobs = bundle(contents, STATUS_FILES)
        self.assertEqual(set(manifest), {"/" + name for name in STATUS_FILES})
        self.assertEqual(set(manifest.values()), set(blobs))
        self.assertNotIn("/privacy.html", manifest)
        self.assertNotIn("/public-assets/beta.js", manifest)
        old, new, beta, full, status_old, status_new = b'old', b'new', b'beta', b'full', b'status-old', b'status-new'
        self.assertEqual(selected_index({}, status_old, old, new, beta, full, status_old, status_new), beta)
        guides = dict.fromkeys(GTA_GUIDE_PATHS, 'hash')
        self.assertEqual(selected_index(guides, status_new, old, new, beta, full, status_old, status_new), full)
        with self.assertRaises(RuntimeError):
            selected_index({}, status_new, old, new, beta, full, status_old, status_new)
        legacy_old, legacy_new = b'legacy-old', b'legacy-new'
        self.assertEqual(selected_index({}, legacy_old, old, new, beta, full, status_old, status_new, legacy_old, legacy_new), beta)
        self.assertEqual(selected_index(guides, legacy_new, old, new, beta, full, status_old, status_new, legacy_old, legacy_new), full)
        with self.assertRaises(RuntimeError):
            selected_index({}, legacy_new, old, new, beta, full, status_old, status_new, legacy_old, legacy_new)
        with self.assertRaises(RuntimeError):
            bundle(contents)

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

    def test_publish_requires_the_exact_active_private_rules(self):
        approved = Path("firestore.rules").read_bytes().replace(b"\r\n", b"\n").strip()
        original = approved.replace(BETA_RULES, b"", 1)
        for actual in (original, without_trading_watch(original), approved, without_trading_watch(approved)):
            with self.subTest(private_rules_active=BETA_RULES in actual):
                remote = [{"rulesetName": "reviewed"}, {"source": {"files": [{"content": actual.decode()}]}}]
                with patch.object(beta, "cloud_json", side_effect=remote), patch.object(
                        beta.subprocess, "check_output", return_value=original):
                    if BETA_RULES in actual:
                        self.assertEqual(beta.rules_preflight(Mock(), require_active=True), actual)
                    else:
                        with self.assertRaisesRegex(RuntimeError, "not active"):
                            beta.rules_preflight(Mock(), require_active=True)

    def test_finish_checks_the_cleanup_function(self):
        for cleanup, accepted in (({"state": "ACTIVE"}, True), ({"state": "FAILED"}, False),
                                   ({"state": "ACTIVE", "serviceConfig": {"secretEnvironmentVariables": [{"key": "unexpected"}]}}, False)):
            with patch.object(beta, "rules_preflight") as rules, patch.object(beta, "require_deployed_function") as registration, patch.object(beta, "cloud_json", return_value=cleanup):
                client = Mock()
                if accepted:
                    beta.verify_deployed_beta(client)
                else:
                    with self.assertRaises(RuntimeError):
                        beta.verify_deployed_beta(client)
                rules.assert_called_once_with(client, require_active=True)
                registration.assert_called_once_with(client)

    def test_bundles_only_five_approved_public_files(self):
        manifest,blobs=bundle()
        self.assertEqual(set(manifest),{"/"+name for name in FILES})
        self.assertEqual(set(manifest.values()),set(blobs))
        self.assertEqual(len(manifest),5)

if __name__=="__main__":
    unittest.main()
